import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { AttendanceAccessService } from './attendance-access.service';
import { AttendanceCalculationService } from './attendance-calculation.service';
import { AnomalyStatus, AttendanceStatus, AuditAction } from '../../../generated/prisma/enums';
import { AnomalyResolutionAction, ResolveAnomalyDto } from '../dto/resolve-anomaly.dto';
import { withDeadlockRetry } from '../utils/attendance-reconciliation-retry.util';

@Injectable()
export class AttendanceAnomalyResolutionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly accessService: AttendanceAccessService,
    private readonly calculationService: AttendanceCalculationService,
  ) {}

  /**
   * Resolves or dismisses a quarantined attendance anomaly with mandatory reason,
   * Anti-Self-Resolution invariant, and audit history.
   * Preserves persistent anomaly classifications and historical traceability in attendance_anomalies.
   */
  async resolveAnomaly(
    recordId: string,
    dto: ResolveAnomalyDto,
    actorUserId: string,
    actorUserType: string,
  ) {
    const record = await this.prisma.attendanceRecord.findUnique({
      where: { id: recordId },
    });

    if (!record) {
      throw new NotFoundException(
        `Attendance record with ID "${recordId}" not found.`,
      );
    }

    // 1. Anti-Self-Resolution Invariant: Managers cannot resolve their own attendance anomalies
    this.accessService.assertNotSelfAction(
      record.userId,
      actorUserId,
      'resolve your own attendance anomaly',
    );

    // 2. Data Scope Check
    await this.accessService.assertSupervisorAccess(
      record.userId,
      actorUserId,
      actorUserType,
      'attendance.resolve_incident',
    );

    // 3. Ensure record currently has an active, unresolved anomaly
    if (!record.hasIntegrityAnomaly || record.anomalyResolvedAt !== null) {
      throw new BadRequestException(
        'This attendance record does not have an active integrity anomaly.',
      );
    }

    return withDeadlockRetry(async () => {
      return this.prisma.$transaction(async (tx) => {
        // Level 3 Lock: AttendanceRecord
        await tx.$queryRaw`
          SELECT id FROM attendance_records WHERE id = ${recordId} FOR UPDATE
        `;

        const lockedRecord = await tx.attendanceRecord.findUniqueOrThrow({
          where: { id: recordId },
        });

        if (!lockedRecord.hasIntegrityAnomaly || lockedRecord.anomalyResolvedAt !== null) {
          throw new BadRequestException(
            'This attendance record does not have an active integrity anomaly.',
          );
        }

        const now = new Date();
        const targetAnomalyStatus =
          dto.action === AnomalyResolutionAction.RESOLVE
            ? AnomalyStatus.RESOLVED
            : AnomalyStatus.DISMISSED;

        // Update all active persisted anomaly items while preserving their anomalyType classification
        await tx.attendanceAnomaly.updateMany({
          where: {
            attendanceRecordId: recordId,
            status: AnomalyStatus.ACTIVE,
          },
          data: {
            status: targetAnomalyStatus,
            resolvedAt: now,
            resolvedByUserId: actorUserId,
            resolutionNotes: dto.notes,
          },
        });

        if (dto.action === AnomalyResolutionAction.RESOLVE) {
          // If resolving, clear anomaly flags and run authoritative recalculation if requested
          await tx.attendanceRecord.update({
            where: { id: recordId },
            data: {
              hasIntegrityAnomaly: false,
              anomalyResolvedAt: now,
              anomalyResolvedByUserId: actorUserId,
              anomalyResolutionNotes: dto.notes,
              version: { increment: 1 },
            },
          });

          if (dto.recalculate !== false) {
            // Trigger recalculation under current locked transaction
            await this.calculationService.recalculateAndPersist(
              recordId,
              {
                isReconciled: true,
                actorUserId,
                skipLocking: true,
              },
              tx,
            );
          }
        } else {
          // DISMISS action: mark anomaly cleared with note, leave as ABSENT
          await tx.attendanceRecord.update({
            where: { id: recordId },
            data: {
              hasIntegrityAnomaly: false,
              anomalyResolvedAt: now,
              anomalyResolvedByUserId: actorUserId,
              anomalyResolutionNotes: dto.notes,
              status: AttendanceStatus.ABSENT,
              version: { increment: 1 },
            },
          });
        }

        const updatedRecord = await tx.attendanceRecord.findUniqueOrThrow({
          where: { id: recordId },
          include: {
            anomalyResolvedBy: {
              select: { id: true, name: true, email: true, userCode: true },
            },
            anomalies: {
              include: {
                resolvedBy: {
                  select: { id: true, name: true, email: true, userCode: true },
                },
              },
              orderBy: { detectedAt: 'desc' },
            },
          },
        });

        await this.auditService.logAudit({
          actorUserId,
          action: AuditAction.STATUS_CHANGE,
          module: 'ATTENDANCE',
          entityType: 'AttendanceRecord',
          entityId: recordId,
          oldValues: {
            status: record.status,
            hasIntegrityAnomaly: record.hasIntegrityAnomaly,
            anomalyType: record.anomalyType,
          },
          newValues: {
            status: updatedRecord.status,
            hasIntegrityAnomaly: false,
            action: dto.action,
            notes: dto.notes,
            resolvedAnomaliesCount: updatedRecord.anomalies.length,
          },
        });

        return updatedRecord;
      });
    });
  }
}
