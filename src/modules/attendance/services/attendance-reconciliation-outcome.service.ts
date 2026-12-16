import { Injectable } from '@nestjs/common';
import { AttendanceCalculationService } from './attendance-calculation.service';
import { AnomalyStatus, AttendanceStatus } from '../../../generated/prisma/enums';
import type { Prisma } from '../../../generated/prisma/client';
import type { AttendanceRecordReconciliationOptions } from '../types/attendance-record-reconciliation.types';

@Injectable()
export class AttendanceReconciliationOutcomeService {
  constructor(private readonly calculationService: AttendanceCalculationService) {}

  async recalculate(tx: Prisma.TransactionClient, recordId: string, options: AttendanceRecordReconciliationOptions) {
    const { now, runId, actorUserId, markReconciled, markQuarantined } = options;
    // Clean attendance: recalculate authoritative metrics
    let calcResult: any;
    try {
      calcResult = await this.calculationService.recalculateAndPersist(
        recordId,
        {
          isReconciled: true,
          actorUserId,
          skipLocking: true,
        },
        tx,
      );
    } catch (calcErr: any) {
      // Calculation engine failure
      const failureAnomaly = {
        type: 'ATTENDANCE_CALCULATION_FAILURE',
        details: `Calculation engine threw unexpected error: ${calcErr.message}`,
      };

      await tx.attendanceAnomaly.create({
        data: {
          attendanceRecordId: recordId,
          reconciliationRunId: runId,
          anomalyType: failureAnomaly.type,
          details: failureAnomaly.details,
          status: AnomalyStatus.ACTIVE,
          detectedAt: now,
        },
      });

      await tx.attendanceRecord.update({
        where: { id: recordId },
        data: {
          hasIntegrityAnomaly: true,
          anomalyType: failureAnomaly.type,
          anomalyDetails: failureAnomaly.details,
          reconciliationRunId: runId,
          anomalyDetectedAt: now,
          status: AttendanceStatus.PENDING_RECONCILIATION,
        },
      });

      markQuarantined();
      return;
    }

    // If calculation engine detected internal anomalies (e.g. OVERLAPPING_SESSIONS)
    if (calcResult.result.hasIntegrityAnomaly) {
      const engineAnomalyType =
        calcResult.result.anomalyType || 'ATTENDANCE_CALCULATION_FAILURE';
      const engineDetails =
        calcResult.result.anomalyDetails ||
        'Calculation engine reported an internal integrity anomaly.';

      const existing = await tx.attendanceAnomaly.findFirst({
        where: {
          attendanceRecordId: recordId,
          anomalyType: engineAnomalyType,
          status: AnomalyStatus.ACTIVE,
        },
      });

      if (!existing) {
        await tx.attendanceAnomaly.create({
          data: {
            attendanceRecordId: recordId,
            reconciliationRunId: runId,
            anomalyType: engineAnomalyType,
            details: engineDetails,
            status: AnomalyStatus.ACTIVE,
            detectedAt: now,
          },
        });
      }

      await tx.attendanceRecord.update({
        where: { id: recordId },
        data: {
          reconciliationRunId: runId,
          anomalyDetectedAt: now,
          status: AttendanceStatus.PENDING_RECONCILIATION,
        },
      });
      markQuarantined();
    } else {
      // If clean and reconciled, transition any previous active anomalies to RESOLVED
      await tx.attendanceAnomaly.updateMany({
        where: {
          attendanceRecordId: recordId,
          status: AnomalyStatus.ACTIVE,
        },
        data: {
          status: AnomalyStatus.RESOLVED,
          resolvedAt: now,
          resolvedByUserId: actorUserId,
          resolutionNotes:
            'Resolved automatically by clean reconciliation recalculation.',
        },
      });

      await tx.attendanceRecord.update({
        where: { id: recordId },
        data: {
          reconciledAt: now,
          reconciliationRunId: runId,
          hasIntegrityAnomaly: false,
          anomalyType: null,
          anomalyDetails: null,
        },
      });
      markReconciled();
    }
  }
}
