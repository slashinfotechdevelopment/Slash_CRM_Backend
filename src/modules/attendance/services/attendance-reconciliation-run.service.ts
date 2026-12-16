import type { Prisma } from '../../../generated/prisma/client';
import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { AttendanceAccessService } from './attendance-access.service';
import { parseDateOnly } from '../utils/attendance-calendar.util';
import { AuditAction, ReconciliationRunStatus } from '../../../generated/prisma/enums';
import { TriggerReconciliationDto } from '../dto/trigger-reconciliation.dto';
import { AttendanceRecordReconciliationService } from './attendance-record-reconciliation.service';
import { withDeadlockRetry } from '../utils/attendance-reconciliation-retry.util';

@Injectable()
export class AttendanceReconciliationRunService {
  private readonly logger = new Logger("AttendanceReconciliationService");

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly accessService: AttendanceAccessService,
    private readonly recordReconciliation: AttendanceRecordReconciliationService,
  ) {}

  /**
   * Triggers authoritative server-side End-of-Day (EOD) attendance reconciliation
   * for a target calendar date (Asia/Kolkata business date).
   *
   * Enforces:
   * - Scheduled shift end + auto-close grace period cutoff validation.
   * - Force reconciliation authorization (attendance.force_reconcile) with mandatory reason.
   * - Monotonic lock hierarchy: Level 3 -> 4 -> 5 -> 7 -> 8.
   * - Identification, multi-anomaly persistence, and quarantine of missing punches, open sessions/breaks.
   * - Idempotent re-run safety and historical traceability.
   */
  async executeReconciliation(
    dto: TriggerReconciliationDto,
    actorUserId: string,
    actorUserType?: string,
  ) {
    const targetDate = parseDateOnly(dto.targetDate);
    const now = new Date();

    // 1. Force Reconciliation Authorization & Reason Validation
    if (dto.forceReconcile) {
      if (!dto.forceReason || dto.forceReason.trim().length < 5) {
        throw new BadRequestException(
          'forceReason is required and must be at least 5 characters when forceReconcile is enabled.',
        );
      }

      const hasForcePermission = await this.accessService.hasPermission(
        actorUserId,
        actorUserType ?? '',
        'attendance.force_reconcile',
      );

      if (!hasForcePermission) {
        throw new ForbiddenException(
          'Forbidden: Actor lacks the "attendance.force_reconcile" permission to bypass shift cutoffs.',
        );
      }
    }

    // 2. Fetch eligible candidate records on targetDate
    const recordWhere: Prisma.AttendanceRecordWhereInput = {
      attendanceDate: targetDate,
    };
    if (dto.departmentId) {
      recordWhere.user = {
        departments: {
          some: { departmentId: dto.departmentId },
        },
      };
    }

    const candidateRecords = await this.prisma.attendanceRecord.findMany({
      where: recordWhere,
      orderBy: { id: 'asc' },
    });

    // 3. Before-cutoff validation:
    // If candidate records exist, inspect whether shift cutoffs have elapsed.
    if (candidateRecords.length > 0 && !dto.forceReconcile) {
      let allBeforeCutoff = true;
      let earliestCutoff: Date | null = null;

      for (const rec of candidateRecords) {
        let graceMinutes = 30;
        try {
          const bp = JSON.parse(rec.breakPolicySnapshot);
          if (bp && typeof bp.autoCloseGraceMinutes === 'number') {
            graceMinutes = bp.autoCloseGraceMinutes;
          }
        } catch {
          // default 30
        }

        const cutoff = new Date(
          rec.shiftEndTimeSnapshot.getTime() + graceMinutes * 60 * 1000,
        );

        if (earliestCutoff === null || cutoff.getTime() < earliestCutoff.getTime()) {
          earliestCutoff = cutoff;
        }

        if (now.getTime() >= cutoff.getTime()) {
          allBeforeCutoff = false;
        }
      }

      if (allBeforeCutoff && earliestCutoff) {
        throw new BadRequestException(
          `Cannot reconcile attendance before shift cutoff has passed (Earliest cutoff: ${earliestCutoff.toISOString()}). Use forceReconcile with required justification and permission to override.`,
        );
      }
    }

    // 4. Create AttendanceReconciliationRun audit entity
    const run = await this.prisma.attendanceReconciliationRun.create({
      data: {
        targetDate,
        departmentId: dto.departmentId ?? null,
        status: ReconciliationRunStatus.IN_PROGRESS,
        triggeredByUserId: actorUserId,
        notes: dto.notes ?? (dto.forceReconcile ? `FORCED: ${dto.forceReason}` : null),
      },
    });

    // 5. Log audit trail for forced reconciliation if applicable
    if (dto.forceReconcile) {
      await this.auditService.logAudit({
        actorUserId,
        action: AuditAction.CREATE,
        module: 'ATTENDANCE',
        entityType: 'AttendanceReconciliationRun',
        entityId: run.id,
        oldValues: { forceReconcile: false },
        newValues: {
          forceReconcile: true,
          forceReason: dto.forceReason,
          targetDate: dto.targetDate,
          candidateCount: candidateRecords.length,
        },
      });
    }

    let totalReconciled = 0;
    let totalQuarantined = 0;
    let totalErrors = 0;
    const errors: any[] = [];

    // 6. Process each candidate record under ACID isolation with deadlock retry
    for (const initialRec of candidateRecords) {
      try {
        await withDeadlockRetry(async () => {
          await this.prisma.$transaction(async (tx) => {
            await this.recordReconciliation.apply(tx, initialRec, {
              now, runId: run.id, forceReconcile: dto.forceReconcile, actorUserId,
              markReconciled: () => { totalReconciled++; },
              markQuarantined: () => { totalQuarantined++; },
            });
          });
        });
      } catch (err: any) {
        this.logger.error(
          `Failed reconciling record ${initialRec.id}: ${err.message}`,
          err.stack,
        );
        totalErrors++;
        errors.push({ recordId: initialRec.id, error: err.message });
      }
    }

    // 7. Finalize run status
    const finalStatus =
      totalErrors > 0 && totalReconciled + totalQuarantined > 0
        ? ReconciliationRunStatus.PARTIAL
        : totalErrors > 0
          ? ReconciliationRunStatus.FAILED
          : ReconciliationRunStatus.COMPLETED;

    const completedRun = await this.prisma.attendanceReconciliationRun.update({
      where: { id: run.id },
      data: {
        status: finalStatus,
        totalRecordsProcessed: candidateRecords.length,
        totalReconciled,
        totalQuarantined,
        totalErrors,
        completedAt: new Date(),
        errorDetails: errors.length > 0 ? (errors as any) : undefined,
      },
    });

    return completedRun;
  }
}
