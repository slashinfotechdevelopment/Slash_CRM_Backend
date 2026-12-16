import { Injectable } from '@nestjs/common';
import { AuditService } from '../../../common/audit/audit.service';
import { AttendanceCalculationService } from './attendance-calculation.service';
import { AnomalyStatus, AttendanceSessionStatus, AttendanceStatus, AuditAction } from '../../../generated/prisma/enums';
import type { AttendanceRecord, Prisma } from '../../../generated/prisma/client';
import type { AttendanceRecordReconciliationOptions } from '../types/attendance-record-reconciliation.types';
import { AttendanceReconciliationOutcomeService } from './attendance-reconciliation-outcome.service';

function hasStrictOverlap(intervals: Array<{ start: Date; end: Date }>): boolean {
  if (intervals.length <= 1) return false;
  const sorted = [...intervals].sort((a, b) => a.start.getTime() - b.start.getTime());
  for (let i = 0; i < sorted.length - 1; i++) {
    if (sorted[i].end.getTime() > sorted[i + 1].start.getTime()) {
      return true;
    }
  }
  return false;
}

@Injectable()
export class AttendanceRecordReconciliationService {
  constructor(
    private readonly auditService: AuditService,
    private readonly calculationService: AttendanceCalculationService,
    private readonly outcome: AttendanceReconciliationOutcomeService,
  ) {}

  async apply(
    tx: Prisma.TransactionClient,
    initialRec: Pick<AttendanceRecord, 'id' | 'userId' | 'attendanceDate'>,
    options: AttendanceRecordReconciliationOptions,
  ) {
    const { now, runId, forceReconcile, actorUserId, markQuarantined } = options;
    // Monotonic Lock Acquisition:
    // Level 3 Lock: AttendanceRecord
    // Level 4 Lock: AttendanceCorrectionRequest
    // Level 5 Lock: AttendanceOvertimeRequest
    // Level 7 Lock: AttendanceSession
    // Level 8 Lock: AttendanceBreak
    await this.calculationService.acquireHierarchyLocks(
      tx,
      initialRec.id,
      initialRec.userId,
      initialRec.attendanceDate,
    );

    // Re-read fresh record and related entities under lock
    const record = await tx.attendanceRecord.findUniqueOrThrow({
      where: { id: initialRec.id },
    });

    // Inspect Cutoff for this specific record
    let autoCloseGraceMinutes = 30;
    try {
      const bp = JSON.parse(record.breakPolicySnapshot);
      if (bp && typeof bp.autoCloseGraceMinutes === 'number') {
        autoCloseGraceMinutes = bp.autoCloseGraceMinutes;
      }
    } catch {
      // default 30
    }

    const cutoffTime = new Date(
      record.shiftEndTimeSnapshot.getTime() +
        autoCloseGraceMinutes * 60 * 1000,
    );
    const isCutoffElapsed = now.getTime() >= cutoffTime.getTime();

    if (!isCutoffElapsed && !forceReconcile) {
      // Skip records whose shift has not concluded yet
      return;
    }

    // Read sessions and breaks under lock
    const sessions = await tx.attendanceSession.findMany({
      where: { attendanceRecordId: record.id },
      orderBy: { rawCheckInAt: 'asc' },
    });

    const breaks = await tx.attendanceBreak.findMany({
      where: { attendanceRecordId: record.id },
      orderBy: { startedAt: 'asc' },
    });

    // -------------------------------------------------------------
    // MULTI-ANOMALY DETECTION ENGINE
    // -------------------------------------------------------------
    const detectedAnomalies: Array<{ type: string; details: string }> = [];

    // Anomaly Case 1: Missing Check-in
    if (sessions.length === 0) {
      detectedAnomalies.push({
        type: 'MISSING_CHECK_IN',
        details: 'No attendance check-in punches recorded for scheduled shift.',
      });
    }

    // Anomaly Case 2: Open Break (break left active at EOD)
    const openBreaks = breaks.filter((b) => b.endedAt === null);
    for (const openBreak of openBreaks) {
      detectedAnomalies.push({
        type: 'OPEN_BREAK',
        details: `Break ${openBreak.id} was not ended before end-of-day cutoff.`,
      });
      // Safe Technical Closure:
      // - Release activeBreakUserId virtual lock
      // - Preserve rawEndedAt as NULL (raw telemetry preserved, never fabricated)
      // - Record isSystemClosed = true and systemClosureReason
      // - Award zero duration
      await tx.attendanceBreak.update({
        where: { id: openBreak.id },
        data: {
          endedAt: openBreak.startedAt,
          rawEndedAt: null,
          isSystemClosed: true,
          systemClosureReason: 'EOD_RECONCILIATION_AUTO_CLOSE',
          paidDurationSeconds: 0,
          unpaidDurationSeconds: 0,
        },
      });
    }

    // Anomaly Case 3: Open Session (session still marked ACTIVE at EOD)
    const openActiveSessions = sessions.filter(
      (s) => s.status === AttendanceSessionStatus.ACTIVE,
    );
    for (const openActiveSession of openActiveSessions) {
      detectedAnomalies.push({
        type: 'OPEN_SESSION',
        details: `Session ${openActiveSession.id} was left open without checkout past cutoff.`,
      });
      // Safe Quarantine:
      // - Release activeSessionUserId virtual lock
      // - Preserve rawCheckInAt, rawCheckOutAt remains NULL (no fabricated punch)
      // - checkOutAt remains NULL, durationSeconds = 0, do NOT mark PRESENT
      await tx.attendanceSession.update({
        where: { id: openActiveSession.id },
        data: {
          status: AttendanceSessionStatus.QUARANTINED,
          isSystemClosed: true,
          systemClosureReason: 'EOD_RECONCILIATION_QUARANTINE',
          checkOutAt: null,
          durationSeconds: 0,
        },
      });
    }

    // Anomaly Case 4: Missing Check-Out (check-in present, but check-out timestamp is missing)
    const missingCheckoutSessions = sessions.filter(
      (s) =>
        s.rawCheckInAt !== null &&
        s.rawCheckOutAt === null &&
        s.status !== AttendanceSessionStatus.ACTIVE &&
        !openActiveSessions.some((oas) => oas.id === s.id),
    );
    for (const missingCheckoutSession of missingCheckoutSessions) {
      detectedAnomalies.push({
        type: 'MISSING_CHECK_OUT',
        details: `Session ${missingCheckoutSession.id} has check-in punch but check-out punch is missing.`,
      });
      if (missingCheckoutSession.status !== AttendanceSessionStatus.QUARANTINED) {
        await tx.attendanceSession.update({
          where: { id: missingCheckoutSession.id },
          data: {
            status: AttendanceSessionStatus.QUARANTINED,
            isSystemClosed: true,
            systemClosureReason: 'EOD_RECONCILIATION_MISSING_CHECKOUT',
            checkOutAt: null,
            durationSeconds: 0,
          },
        });
      }
    }

    // Anomaly Case 5: Invalid Break Interval (e.g. startedAt >= endedAt)
    const invalidBreaks = breaks.filter(
      (b) => b.endedAt !== null && b.startedAt.getTime() >= b.endedAt.getTime(),
    );
    for (const ib of invalidBreaks) {
      detectedAnomalies.push({
        type: 'INVALID_BREAK_INTERVAL',
        details: `Break ${ib.id} startedAt (${ib.startedAt.toISOString()}) >= endedAt (${ib.endedAt!.toISOString()}).`,
      });
    }

    // Anomaly Case 6: Shift or Policy Configuration Discrepancy
    if (
      !record.isOvernightSnapshot &&
      record.shiftStartTimeSnapshot.getTime() >=
        record.shiftEndTimeSnapshot.getTime()
    ) {
      detectedAnomalies.push({
        type: 'POLICY_OR_SHIFT_CONFIGURATION_ISSUE',
        details:
          'Shift start time is equal to or later than shift end time on non-overnight shift snapshot.',
      });
    }

    // Anomaly Case 7: Overlapping Sessions Check
    const completedIntervals = sessions
      .filter(
        (s) =>
          s.status === AttendanceSessionStatus.COMPLETED &&
          s.checkInAt &&
          s.checkOutAt &&
          !s.isSystemClosed,
      )
      .map((s) => ({ start: s.checkInAt!, end: s.checkOutAt! }));

    if (hasStrictOverlap(completedIntervals)) {
      detectedAnomalies.push({
        type: 'OVERLAPPING_SESSIONS',
        details: 'Overlapping completed attendance sessions detected on the same day.',
      });
    }

    // -------------------------------------------------------------
    // ANOMALY PERSISTENCE & CLASSIFICATION
    // -------------------------------------------------------------
    if (detectedAnomalies.length > 0) {
      // Persist every detected anomaly in attendance_anomalies table idempotently
      for (const anomaly of detectedAnomalies) {
        const existingActive = await tx.attendanceAnomaly.findFirst({
          where: {
            attendanceRecordId: record.id,
            anomalyType: anomaly.type,
            status: AnomalyStatus.ACTIVE,
          },
        });

        if (!existingActive) {
          await tx.attendanceAnomaly.create({
            data: {
              attendanceRecordId: record.id,
              reconciliationRunId: runId,
              anomalyType: anomaly.type,
              details: anomaly.details,
              status: AnomalyStatus.ACTIVE,
              detectedAt: now,
            },
          });
        }
      }

      const primaryAnomaly = detectedAnomalies[0];
      const combinedDetails = detectedAnomalies
        .map((a) => `[${a.type}] ${a.details}`)
        .join('; ');

      await tx.attendanceRecord.update({
        where: { id: record.id },
        data: {
          hasIntegrityAnomaly: true,
          anomalyType: primaryAnomaly.type,
          anomalyDetails: combinedDetails,
          anomalyDetectedAt: now,
          reconciliationRunId: runId,
          status: AttendanceStatus.PENDING_RECONCILIATION,
          version: { increment: 1 },
        },
      });

      await this.auditService.logAudit({
        actorUserId,
        action: AuditAction.UPDATE,
        module: 'ATTENDANCE',
        entityType: 'AttendanceRecord',
        entityId: record.id,
        oldValues: {
          status: record.status,
          hasIntegrityAnomaly: record.hasIntegrityAnomaly,
        },
        newValues: {
          status: AttendanceStatus.PENDING_RECONCILIATION,
          hasIntegrityAnomaly: true,
          anomalyType: primaryAnomaly.type,
          anomalyDetails: combinedDetails,
          reconciliationRunId: runId,
          detectedAnomalyCount: detectedAnomalies.length,
        },
      });

      markQuarantined();
    } else {
      await this.outcome.recalculate(tx, record.id, options);
    }
  }
}
