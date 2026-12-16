import { AttendanceBreak, AttendanceOvertimeRequest, AttendanceRecord, AttendanceSession } from '../../../generated/prisma/client';
import { AttendanceSessionStatus, AttendanceStatus, OvertimeApprovalStatus } from '../../../generated/prisma/enums';
import { hasStrictOverlap, intersectIntervals, mergeIntervals, subtractIntervals, TimeInterval, totalDisjointDurationSeconds } from './attendance-interval.util';
import type { CalculationResult } from '../types/attendance-calculation.types';
import { allocateAttendanceBreaks } from './attendance-break-allocation.util';

/**
   * Deterministically calculates attendance totals, break allocations, verified overtime,
   * and attendance status using persisted records and immutable historical snapshots.
   * This is a pure computation without side-effects.
   */
export function computeAttendance(
  record: AttendanceRecord,
  sessions: AttendanceSession[],
  breaks: AttendanceBreak[],
  approvedOvertimes: AttendanceOvertimeRequest[],
  options: { isReconciled?: boolean } = {},
): CalculationResult {
  let hasIntegrityAnomaly = false;
  let anomalyType: string | null = null;
  let anomalyDetails: string | null = null;

  const setAnomaly = (type: string, details: string) => {
    if (!hasIntegrityAnomaly) {
      hasIntegrityAnomaly = true;
      anomalyType = type;
      anomalyDetails = details;
    }
  };

  // -------------------------------------------------------------
  // 1. GROSS WORKING DURATION CALCULATION
  // -------------------------------------------------------------
  let hasIncompleteSession = false;
  const completedSessionIntervals: TimeInterval[] = [];

  for (const s of sessions) {
    if (s.status === AttendanceSessionStatus.QUARANTINED || (s as any).isSystemClosed) {
      setAnomaly(
        'OPEN_SESSION',
        `Session ${s.id} was quarantined by reconciliation without an employee check-out.`,
      );
      continue;
    }

    if (
      s.status === AttendanceSessionStatus.ACTIVE ||
      !s.checkOutAt
    ) {
      hasIncompleteSession = true;
      continue;
    }

    const checkInTime = s.checkInAt ?? s.rawCheckInAt;
    const checkOutTime = s.checkOutAt ?? s.rawCheckOutAt;

    if (!checkInTime || !checkOutTime) {
      setAnomaly('MISSING_SESSION_TIMESTAMPS', `Session ${s.id} has missing timestamps.`);
      continue;
    }

    if (checkInTime.getTime() >= checkOutTime.getTime()) {
      setAnomaly(
        'INVALID_SESSION_TIMESTAMPS',
        `Session ${s.id} checkInAt (${checkInTime.toISOString()}) >= checkOutAt (${checkOutTime.toISOString()}).`,
      );
      continue;
    }

    completedSessionIntervals.push({
      start: new Date(checkInTime.getTime()),
      end: new Date(checkOutTime.getTime()),
    });
  }

  // Check for overlapping sessions
  if (hasStrictOverlap(completedSessionIntervals)) {
    setAnomaly(
      'OVERLAPPING_SESSIONS',
      'Overlapping completed attendance sessions detected on the same day.',
    );
  }

  // Merge sessions into disjoint canonical intervals (eliminates double-counting)
  const disjointSessions = mergeIntervals(completedSessionIntervals);
  const grossWorkingDurationSeconds =
    totalDisjointDurationSeconds(disjointSessions);

  const { hasIncompleteBreak, breakAllocations, unpaidBreakIntervals, paidBreakDurationSeconds, unpaidBreakDurationSeconds, breakPolicy } =
    allocateAttendanceBreaks(record, sessions, breaks, setAnomaly);

  // -------------------------------------------------------------
  // 3. NET WORKING DURATION
  // -------------------------------------------------------------
  // Only unpaid breaks are deducted from gross session duration.
  // Paid breaks are already legitimately included in working hours.
  const netWorkingDurationSeconds = Math.max(
    0,
    grossWorkingDurationSeconds - unpaidBreakDurationSeconds,
  );

  // -------------------------------------------------------------
  // 4. GEOMETRIC OVERTIME CALCULATION
  // -------------------------------------------------------------
  // Actual post-shift work intervals: actual working sessions strictly after shift end time
  const shiftEnd = new Date(record.shiftEndTimeSnapshot.getTime());
  const farFuture = new Date(shiftEnd.getTime() + 7 * 24 * 3600 * 1000); // +7 days
  const postShiftWindow: TimeInterval[] = [{ start: shiftEnd, end: farFuture }];

  const actualPostShiftWork = intersectIntervals(
    disjointSessions,
    postShiftWindow,
  );

  // Approved overtime authorization windows
  const approvedWindows: TimeInterval[] = [];
  for (const ot of approvedOvertimes) {
    if (
      ot.status === OvertimeApprovalStatus.APPROVED &&
      ot.startTime &&
      ot.endTime &&
      ot.startTime.getTime() < ot.endTime.getTime()
    ) {
      const requestedDurationMs =
        ot.endTime.getTime() - ot.startTime.getTime();
      const approvedDurationMs =
        ot.approvedDurationMinutes != null
          ? ot.approvedDurationMinutes * 60 * 1000
          : requestedDurationMs;
      const effectiveEnd = new Date(
        ot.startTime.getTime() +
          Math.min(requestedDurationMs, approvedDurationMs),
      );

      if (ot.startTime.getTime() < effectiveEnd.getTime()) {
        approvedWindows.push({
          start: new Date(ot.startTime.getTime()),
          end: effectiveEnd,
        });
      }
    }
  }

  // Merge approved overtime windows into disjoint union (prevents double-counting)
  const mergedApprovedWindows = mergeIntervals(approvedWindows);

  // Geometric intersection: W_authorized = W_post ∩ U_auth
  const eligibleOvertimeIntervals = intersectIntervals(
    actualPostShiftWork,
    mergedApprovedWindows,
  );

  // Subtract unpaid breaks falling inside the eligible overtime window
  const verifiedOvertimeIntervals = subtractIntervals(
    eligibleOvertimeIntervals,
    unpaidBreakIntervals,
  );

  const verifiedOvertimeSeconds = totalDisjointDurationSeconds(
    verifiedOvertimeIntervals,
  );

  // -------------------------------------------------------------
  // 5. ATTENDANCE STATUS EVALUATION
  // -------------------------------------------------------------
  const fullDayThreshold = record.fullDayThresholdSecondsSnapshot;
  const halfDayThreshold = record.halfDayThresholdSecondsSnapshot;

  // Server-side reconciliation cutoff check using historical immutable snapshot
  const now = new Date();
  const autoCloseGraceMinutes =
    (breakPolicy as any)?.autoCloseGraceMinutes ?? 30;
  const cutoffTimestamp = new Date(
    record.shiftEndTimeSnapshot.getTime() + autoCloseGraceMinutes * 60 * 1000,
  );
  const isCutoffPassed = now.getTime() >= cutoffTimestamp.getTime();
  const effectiveIsReconciled = Boolean(
    options.isReconciled && isCutoffPassed,
  );

  let status = record.status;

  if (hasIntegrityAnomaly) {
    // Data integrity anomalies are quarantined for administrative review
    status = AttendanceStatus.PENDING_RECONCILIATION;
  } else if (hasIncompleteSession || hasIncompleteBreak) {
    // Workday is still actively in progress
    status = AttendanceStatus.PENDING_RECONCILIATION;
  } else {
    if (netWorkingDurationSeconds >= fullDayThreshold) {
      status = AttendanceStatus.PRESENT;
    } else if (netWorkingDurationSeconds >= halfDayThreshold) {
      status = AttendanceStatus.HALF_DAY;
    } else {
      // Absence cutoff rule:
      // Only mark ABSENT if reconciliation has occurred AND server cutoff has passed;
      // otherwise remain PENDING_RECONCILIATION.
      // Invariant: approved leave, holidays, and weekly-offs must NEVER be converted to ABSENT.
      if (
        record.status === AttendanceStatus.ON_LEAVE ||
        record.status === AttendanceStatus.HOLIDAY ||
        record.status === AttendanceStatus.WEEKLY_OFF
      ) {
        status = record.status;
      } else if (effectiveIsReconciled) {
        status = AttendanceStatus.ABSENT;
      } else {
        status = AttendanceStatus.PENDING_RECONCILIATION;
      }
    }
  }

  return {
    grossWorkingDurationSeconds,
    paidBreakDurationSeconds,
    unpaidBreakDurationSeconds,
    netWorkingDurationSeconds,
    verifiedOvertimeSeconds,
    status,
    hasIntegrityAnomaly,
    anomalyType,
    anomalyDetails,
    hasIncompleteSession,
    hasIncompleteBreak,
    breakAllocations,
    overtimeIntervals: verifiedOvertimeIntervals,
  };
}
