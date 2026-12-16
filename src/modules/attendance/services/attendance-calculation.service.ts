import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { AttendanceBreak, AttendanceRecord } from '../../../generated/prisma/client';
import { AuditAction, OvertimeApprovalStatus } from '../../../generated/prisma/enums';
import type { CalculationResult } from '../types/attendance-calculation.types';
import { computeAttendance } from '../utils/attendance-calculation.util';

@Injectable()
export class AttendanceCalculationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Monotonically acquires pessimistic locks according to the global hierarchy:
   * Level 3 (AttendanceRecord) -> Level 4 (AttendanceCorrectionRequest) ->
   * Level 5 (AttendanceOvertimeRequest) -> Level 7 (AttendanceSession) -> Level 8 (AttendanceBreak).
   */
  async acquireHierarchyLocks(
    tx: any,
    attendanceRecordId: string,
    userId: string,
    attendanceDate: Date,
  ): Promise<void> {
    // Level 3 Lock: AttendanceRecord
    await tx.$queryRaw`
      SELECT id FROM attendance_records WHERE id = ${attendanceRecordId} FOR UPDATE
    `;

    // Level 4 Lock: AttendanceCorrectionRequest (ordered by id ASC)
    await tx.$queryRaw`
      SELECT id FROM attendance_correction_requests
      WHERE attendance_record_id = ${attendanceRecordId}
      ORDER BY id ASC
      FOR UPDATE
    `;

    // Level 5 Lock: AttendanceOvertimeRequest (ordered by id ASC)
    await tx.$queryRaw`
      SELECT id FROM attendance_overtime_requests
      WHERE user_id = ${userId} AND attendance_date = ${attendanceDate}
      ORDER BY id ASC
      FOR UPDATE
    `;

    // Level 7 Lock: AttendanceSession (ordered by id ASC)
    await tx.$queryRaw`
      SELECT id FROM attendance_sessions
      WHERE attendance_record_id = ${attendanceRecordId}
      ORDER BY id ASC
      FOR UPDATE
    `;

    // Level 8 Lock: AttendanceBreak (ordered by id ASC)
    await tx.$queryRaw`
      SELECT id FROM attendance_breaks
      WHERE attendance_record_id = ${attendanceRecordId}
      ORDER BY id ASC
      FOR UPDATE
    `;
  }

  /**
   * Recalculates an attendance record under an ACID transaction adhering strictly
   * to the global 8-level lock hierarchy:
   * Level 3 (AttendanceRecord) -> Level 5 (AttendanceOvertimeRequest) ->
   * Level 7 (AttendanceSession) -> Level 8 (AttendanceBreak).
   *
   * Updates persisted totals and individual break allocations idempotently.
   * Generates audit log only when values have genuinely changed.
   */
  async recalculateAndPersist(
    attendanceRecordId: string,
    options: {
      isReconciled?: boolean;
      actorUserId?: string;
      skipLocking?: boolean;
    } = {},
    existingTx?: any,
  ): Promise<{
    updated: boolean;
    record: AttendanceRecord;
    result: CalculationResult;
  }> {
    // Pre-flight read to fetch identifiers
    const initial = await (existingTx || this.prisma).attendanceRecord.findUnique({
      where: { id: attendanceRecordId },
      select: { id: true, userId: true, attendanceDate: true },
    });

    if (!initial) {
      throw new NotFoundException(
        `AttendanceRecord with ID "${attendanceRecordId}" not found.`,
      );
    }

    const runWithTx = async (tx: any) => {
      if (!options.skipLocking) {
        await this.acquireHierarchyLocks(
          tx,
          attendanceRecordId,
          initial.userId,
          initial.attendanceDate,
        );
      }

      // Read locked records under transaction (recalculation uses immutable historical snapshots only)
      const record = await tx.attendanceRecord.findUniqueOrThrow({
        where: { id: attendanceRecordId },
      });

      const sessions = await tx.attendanceSession.findMany({
        where: { attendanceRecordId },
        orderBy: { rawCheckInAt: 'asc' },
      });

      const breaks = await tx.attendanceBreak.findMany({
        where: { attendanceRecordId },
        orderBy: { startedAt: 'asc' },
      });

      const approvedOvertimes = await tx.attendanceOvertimeRequest.findMany({
        where: {
          userId: record.userId,
          attendanceDate: record.attendanceDate,
          status: OvertimeApprovalStatus.APPROVED,
        },
        orderBy: { startTime: 'asc' },
      });

      // Execute deterministic calculation
      const result = computeAttendance(
        record,
        sessions,
        breaks,
        approvedOvertimes,
        options,
      );

      // Synchronize individual session durationSeconds
      for (const s of sessions) {
        if (s.checkInAt && s.checkOutAt) {
          const dur = Math.max(
            0,
            Math.floor(
              (s.checkOutAt.getTime() - s.checkInAt.getTime()) / 1000,
            ),
          );
          if (s.durationSeconds !== dur) {
            await tx.attendanceSession.update({
              where: { id: s.id },
              data: { durationSeconds: dur },
            });
          }
        }
      }

      // Synchronize individual break allocations
      for (const alloc of result.breakAllocations) {
        const b = breaks.find((item: AttendanceBreak) => item.id === alloc.breakId);
        if (
          b &&
          (b.paidDurationSeconds !== alloc.paidDurationSeconds ||
            b.unpaidDurationSeconds !== alloc.unpaidDurationSeconds)
        ) {
          await tx.attendanceBreak.update({
            where: { id: alloc.breakId },
            data: {
              paidDurationSeconds: alloc.paidDurationSeconds,
              unpaidDurationSeconds: alloc.unpaidDurationSeconds,
            },
          });
        }
      }

      // Check if AttendanceRecord totals or status changed
      const hasChanged =
        record.grossWorkingDurationSeconds !==
          result.grossWorkingDurationSeconds ||
        record.paidBreakDurationSeconds !== result.paidBreakDurationSeconds ||
        record.unpaidBreakDurationSeconds !==
          result.unpaidBreakDurationSeconds ||
        record.netWorkingDurationSeconds !==
          result.netWorkingDurationSeconds ||
        record.verifiedOvertimeSeconds !== result.verifiedOvertimeSeconds ||
        record.status !== result.status ||
        record.hasIntegrityAnomaly !== result.hasIntegrityAnomaly ||
        record.anomalyType !== result.anomalyType;

      let finalRecord = record;

      if (hasChanged) {
        finalRecord = await tx.attendanceRecord.update({
          where: { id: record.id },
          data: {
            grossWorkingDurationSeconds: result.grossWorkingDurationSeconds,
            paidBreakDurationSeconds: result.paidBreakDurationSeconds,
            unpaidBreakDurationSeconds: result.unpaidBreakDurationSeconds,
            netWorkingDurationSeconds: result.netWorkingDurationSeconds,
            verifiedOvertimeSeconds: result.verifiedOvertimeSeconds,
            status: result.status,
            hasIntegrityAnomaly: result.hasIntegrityAnomaly,
            anomalyType: result.anomalyType,
            anomalyDetails: result.anomalyDetails,
            version: { increment: 1 },
          },
        });

        await this.auditService.logAudit({
          actorUserId: options.actorUserId ?? record.userId,
          action: AuditAction.UPDATE,
          module: 'ATTENDANCE',
          entityType: 'AttendanceRecord',
          entityId: record.id,
          oldValues: {
            grossWorkingDurationSeconds: record.grossWorkingDurationSeconds,
            paidBreakDurationSeconds: record.paidBreakDurationSeconds,
            unpaidBreakDurationSeconds: record.unpaidBreakDurationSeconds,
            netWorkingDurationSeconds: record.netWorkingDurationSeconds,
            verifiedOvertimeSeconds: record.verifiedOvertimeSeconds,
            status: record.status,
            hasIntegrityAnomaly: record.hasIntegrityAnomaly,
          },
          newValues: {
            grossWorkingDurationSeconds:
              finalRecord.grossWorkingDurationSeconds,
            paidBreakDurationSeconds: finalRecord.paidBreakDurationSeconds,
            unpaidBreakDurationSeconds: finalRecord.unpaidBreakDurationSeconds,
            netWorkingDurationSeconds: finalRecord.netWorkingDurationSeconds,
            verifiedOvertimeSeconds: finalRecord.verifiedOvertimeSeconds,
            status: finalRecord.status,
            hasIntegrityAnomaly: finalRecord.hasIntegrityAnomaly,
          },
        });
      }

      return {
        updated: hasChanged,
        record: finalRecord,
        result,
      };
    };

    if (existingTx) {
      return runWithTx(existingTx);
    }
    return this.prisma.$transaction(async (tx) => runWithTx(tx));
  }
}
