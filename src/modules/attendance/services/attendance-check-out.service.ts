import { BadRequestException, Injectable } from '@nestjs/common';
import { AttendanceSessionStatus, AuditAction } from '../../../generated/prisma/enums';
import { CheckOutDto } from '../dto/check-out.dto';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { AttendanceCalculationService } from './attendance-calculation.service';

@Injectable()
export class AttendanceCheckOutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly calculationService: AttendanceCalculationService,
  ) {}

  /**
   * Performs server-authoritative employee check-out:
   * - Prevents check-out without an active session
   * - Prevents check-out during an ongoing active break
   * - Computes authoritative session duration
   * - Recalculates gross working duration, net working duration, and attendance status
   */
  async checkOut(userId: string, dto: CheckOutDto = {}, actorUserId?: string) {
    const now = new Date();

    const activeSession = await this.prisma.attendanceSession.findFirst({
      where: { userId, status: AttendanceSessionStatus.ACTIVE },
      include: {
        attendanceRecord: true,
      },
    });

    if (!activeSession) {
      throw new BadRequestException(
        'No active attendance session found. You must check in before checking out.',
      );
    }

    const activeBreak = await this.prisma.attendanceBreak.findFirst({
      where: { userId, endedAt: null },
    });

    if (activeBreak) {
      throw new BadRequestException(
        'Cannot check out while a break is active. Please end your break first.',
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      // Monotonic Level 3 -> 5 -> 7 -> 8 Lock Acquisition
      await this.calculationService.acquireHierarchyLocks(
        tx,
        activeSession.attendanceRecordId,
        userId,
        activeSession.attendanceRecord.attendanceDate,
      );

      const session = await tx.attendanceSession.findUniqueOrThrow({
        where: { id: activeSession.id },
      });

      if (session.status !== AttendanceSessionStatus.ACTIVE) {
        throw new BadRequestException('Attendance session is no longer active.');
      }

      // Check for active breaks on this record under Level 8 lock
      const activeBreakUnderLock = await tx.attendanceBreak.findFirst({
        where: {
          attendanceRecordId: activeSession.attendanceRecordId,
          endedAt: null,
        },
      });
      if (activeBreakUnderLock) {
        throw new BadRequestException(
          'Cannot check out while a break is active. Please end your break first.',
        );
      }

      const checkInTime = session.checkInAt ?? session.rawCheckInAt;
      const durationSeconds = Math.max(
        0,
        Math.floor((now.getTime() - checkInTime.getTime()) / 1000),
      );

      const updatedSession = await tx.attendanceSession.update({
        where: { id: session.id },
        data: {
          rawCheckOutAt: now,
          checkOutAt: now,
          durationSeconds,
          status: AttendanceSessionStatus.COMPLETED,
        },
      });

      const { record: updatedRecord } =
        await this.calculationService.recalculateAndPersist(
          activeSession.attendanceRecordId,
          { isReconciled: false, actorUserId, skipLocking: true },
          tx,
        );

      return { session: updatedSession, record: updatedRecord };
    });

    await this.auditService.logAudit({
      actorUserId: actorUserId ?? userId,
      action: AuditAction.UPDATE,
      module: 'ATTENDANCE',
      entityType: 'AttendanceSession',
      entityId: result.session.id,
      newValues: {
        userId,
        checkOutAt: now.toISOString(),
        durationSeconds: result.session.durationSeconds,
        status: result.session.status,
      },
    });

    return {
      session: result.session,
      record: {
        id: result.record.id,
        grossWorkingDurationSeconds: result.record.grossWorkingDurationSeconds,
        paidBreakDurationSeconds: result.record.paidBreakDurationSeconds,
        unpaidBreakDurationSeconds: result.record.unpaidBreakDurationSeconds,
        netWorkingDurationSeconds: result.record.netWorkingDurationSeconds,
        status: result.record.status,
      },
    };
  }
}
