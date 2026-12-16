import { AttendanceBreak, AttendanceRecord, AttendanceSession } from '../../../generated/prisma/client';
import { parseBreakPolicySnapshot } from './attendance-break-policy.util';
import { hasStrictOverlap, intervalDurationSeconds, TimeInterval } from './attendance-interval.util';
import type { BreakAllocationItem } from '../types/attendance-calculation.types';

export function allocateAttendanceBreaks(
  record: Pick<AttendanceRecord, 'breakPolicySnapshot'>,
  sessions: AttendanceSession[],
  breaks: AttendanceBreak[],
  setAnomaly: (type: string, details: string) => void,
) {
  let hasIncompleteBreak = false;
  const completedBreaks: Array<{
    breakRecord: AttendanceBreak;
    interval: TimeInterval;
    rawDuration: number;
  }> = [];

  for (const b of breaks) {
    if ((b as any).isSystemClosed) {
      setAnomaly(
        'OPEN_BREAK',
        `Break ${b.id} was terminated by system reconciliation (no employee punch-out).`,
      );
      continue;
    }

    if (!b.endedAt) {
      hasIncompleteBreak = true;
      setAnomaly(
        'ACTIVE_BREAK_UNRESOLVED',
        `Break ${b.id} has no endedAt timestamp and cannot be allocated.`,
      );
      continue;
    }

    if (b.startedAt.getTime() >= b.endedAt.getTime()) {
      setAnomaly(
        'INVALID_BREAK_TIMESTAMPS',
        `Break ${b.id} startedAt (${b.startedAt.toISOString()}) >= endedAt (${b.endedAt.toISOString()}).`,
      );
      continue;
    }

    const interval: TimeInterval = {
      start: new Date(b.startedAt.getTime()),
      end: new Date(b.endedAt.getTime()),
    };

    completedBreaks.push({
      breakRecord: b,
      interval,
      rawDuration: intervalDurationSeconds(interval),
    });
  }

  // Check for overlapping breaks
  const breakIntervalsOnly = completedBreaks.map((cb) => cb.interval);
  if (hasStrictOverlap(breakIntervalsOnly)) {
    setAnomaly(
      'OVERLAPPING_BREAKS',
      'Multiple breaks overlap in time on this attendance record.',
    );
  }

  // Parse immutable break policy snapshot
  const breakPolicy = parseBreakPolicySnapshot(record.breakPolicySnapshot);
  if (!breakPolicy) {
    setAnomaly(
      'INVALID_BREAK_POLICY_SNAPSHOT',
      'Attendance record is missing a valid break policy snapshot.',
    );
  }

  const totalPaidAllowanceSeconds = breakPolicy
    ? (breakPolicy.paidAllowanceMinutes ?? 0) * 60
    : 0;

  // Chronologically sort completed breaks by start time
  completedBreaks.sort(
    (a, b) => a.interval.start.getTime() - b.interval.start.getTime(),
  );

  const validCompletedSessions = sessions.filter(
    (s) =>
      s.checkInAt &&
      s.checkOutAt &&
      s.checkInAt.getTime() < s.checkOutAt.getTime(),
  );

  let usedPaidAllowanceSeconds = 0;
  const breakAllocations: BreakAllocationItem[] = [];
  const unpaidBreakIntervals: TimeInterval[] = [];

  for (const cb of completedBreaks) {
    // 1. Check for overlap with another completed break
    const isOverlappingWithOtherBreak = completedBreaks.some(
      (other) =>
        other.breakRecord.id !== cb.breakRecord.id &&
        cb.interval.start.getTime() < other.interval.end.getTime() &&
        other.interval.start.getTime() < cb.interval.end.getTime(),
    );

    // 2. Check full containment within a single valid attendance session
    const containingSession = validCompletedSessions.find(
      (s) =>
        s.checkInAt!.getTime() <= cb.interval.start.getTime() &&
        cb.interval.end.getTime() <= s.checkOutAt!.getTime(),
    );

    // 3. Classify specific anomaly if containment fails
    if (!containingSession) {
      const intersectingSessions = validCompletedSessions.filter(
        (s) =>
          s.checkInAt!.getTime() < cb.interval.end.getTime() &&
          cb.interval.start.getTime() < s.checkOutAt!.getTime(),
      );

      if (intersectingSessions.length === 0) {
        setAnomaly(
          'BREAK_OUTSIDE_SESSION',
          `Break ${cb.breakRecord.id} occurred completely outside working sessions.`,
        );
      } else if (intersectingSessions.length > 1) {
        setAnomaly(
          'BREAK_OVERLAPS_MULTIPLE_SESSIONS',
          `Break ${cb.breakRecord.id} spans across multiple distinct working sessions.`,
        );
      } else {
        // Exactly 1 intersecting session, but break starts before check-in or ends after check-out
        const s = intersectingSessions[0];
        if (cb.interval.start.getTime() < s.checkInAt!.getTime()) {
          setAnomaly(
            'BREAK_NOT_CONTAINED_IN_SESSION',
            `Break ${cb.breakRecord.id} started before session check-in time (${s.checkInAt!.toISOString()}).`,
          );
        } else if (cb.interval.end.getTime() > s.checkOutAt!.getTime()) {
          setAnomaly(
            'BREAK_NOT_CONTAINED_IN_SESSION',
            `Break ${cb.breakRecord.id} ended after session check-out time (${s.checkOutAt!.toISOString()}).`,
          );
        }
      }
    }

    if (isOverlappingWithOtherBreak) {
      setAnomaly(
        'OVERLAPPING_BREAKS',
        `Break ${cb.breakRecord.id} overlaps in time with another break.`,
      );
    }

    const isValidBreak =
      Boolean(containingSession) && !isOverlappingWithOtherBreak;

    let paidDurationSeconds = 0;
    let unpaidDurationSeconds = 0;

    if (isValidBreak) {
      // Valid break: allocate paid allowance chronologically
      const effectiveDuration = cb.rawDuration;
      const remainingAllowance = Math.max(
        0,
        totalPaidAllowanceSeconds - usedPaidAllowanceSeconds,
      );

      paidDurationSeconds = Math.min(
        effectiveDuration,
        remainingAllowance,
      );
      unpaidDurationSeconds = Math.max(
        0,
        effectiveDuration - paidDurationSeconds,
      );

      usedPaidAllowanceSeconds += paidDurationSeconds;

      if (unpaidDurationSeconds > 0) {
        const unpaidStart = new Date(
          cb.interval.start.getTime() + paidDurationSeconds * 1000,
        );
        unpaidBreakIntervals.push({
          start: unpaidStart,
          end: cb.interval.end,
        });
      }
    } else {
      // Invalid break: quarantined! Zero out paid/unpaid durations and do not deduct from work
      paidDurationSeconds = 0;
      unpaidDurationSeconds = 0;
    }

    breakAllocations.push({
      breakId: cb.breakRecord.id,
      breakTypeId: cb.breakRecord.breakTypeId,
      totalDurationSeconds: cb.rawDuration,
      paidDurationSeconds,
      unpaidDurationSeconds,
      isOutsideSession: !isValidBreak,
      interval: cb.interval,
    });
  }

  const paidBreakDurationSeconds = usedPaidAllowanceSeconds;
  const unpaidBreakDurationSeconds = breakAllocations.reduce(
    (sum, b) => sum + b.unpaidDurationSeconds,
    0,
  );
  return { hasIncompleteBreak, breakAllocations, unpaidBreakIntervals, paidBreakDurationSeconds, unpaidBreakDurationSeconds, breakPolicy };
}
