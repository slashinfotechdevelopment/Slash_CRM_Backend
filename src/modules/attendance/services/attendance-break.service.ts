import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, Injectable } from '@nestjs/common';
import { AttendanceSessionStatus, AuditAction } from '../../../generated/prisma/enums';
import { EndBreakDto, StartBreakDto } from '../dto/start-break.dto';
import { parseBreakPolicySnapshot } from '../utils/attendance-break-policy.util';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { AttendanceCalculationService } from './attendance-calculation.service';

@Injectable()
export class AttendanceBreakService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly calculationService: AttendanceCalculationService,
  ) {}

  /**
   * Starts an employee break:
   * - Enforces active session prerequisite
   * - Enforces single active break per employee
   * - Validates break type against the shift's immutable break policy snapshot
   */
  async startBreak(userId: string, dto: StartBreakDto, actorUserId?: string) {
    const now = new Date();

    const activeSession = await this.prisma.attendanceSession.findFirst({
      where: { userId, status: AttendanceSessionStatus.ACTIVE },
      include: {
        attendanceRecord: true,
      },
    });

    if (!activeSession) {
      throw new BadRequestException(
        'Cannot start a break without an active attendance session.',
      );
    }

    const activeBreak = await this.prisma.attendanceBreak.findFirst({
      where: { userId, endedAt: null },
    });

    if (activeBreak) {
      throw new ConflictException(
        'Employee already has an active break. Please end the current break before starting another.',
      );
    }

    const record = activeSession.attendanceRecord;
    let breakPolicy = parseBreakPolicySnapshot(record.breakPolicySnapshot);

    if (
      !breakPolicy ||
      !breakPolicy.breakTypes ||
      breakPolicy.breakTypes.length === 0
    ) {
      const shiftDef = await this.prisma.shiftDefinition.findUnique({
        where: { id: record.shiftDefinitionId },
      });
      if (shiftDef?.breakPolicySnapshot) {
        const fresh = parseBreakPolicySnapshot(shiftDef.breakPolicySnapshot);
        if (fresh && fresh.breakTypes && fresh.breakTypes.length > 0) {
          breakPolicy = fresh;
          await this.prisma.attendanceRecord
            .update({
              where: { id: record.id },
              data: { breakPolicySnapshot: shiftDef.breakPolicySnapshot },
            })
            .catch(() => null);
        }
      }
    }

    if (!breakPolicy) {
      throw new BadRequestException(
        'Attendance record is missing a valid break policy snapshot.',
      );
    }

    const requestedCode = dto.breakTypeId.trim().toUpperCase();
    const matchedBreakType = breakPolicy.breakTypes.find(
      (bt) => bt.code === requestedCode || bt.breakTypeId === requestedCode,
    );

    if (!matchedBreakType) {
      const allowed = breakPolicy.breakTypes.map((bt) => bt.code).join(', ');
      throw new BadRequestException(
        `Invalid break type "${dto.breakTypeId}". Allowed types for this shift: ${allowed}`,
      );
    }

    try {
      const createdBreak = await this.prisma.$transaction(async (tx) => {
        // Level 3 Lock: AttendanceRecord
        await tx.$queryRaw`
          SELECT id FROM attendance_records WHERE id = ${record.id} FOR UPDATE
        `;

        // Concurrency double-check under lock: verify session is still active
        const sessionUnderLock = await tx.attendanceSession.findFirst({
          where: {
            id: activeSession.id,
            status: AttendanceSessionStatus.ACTIVE,
          },
        });
        if (!sessionUnderLock) {
          throw new BadRequestException(
            'Cannot start a break: the attendance session is no longer active.',
          );
        }

        // Concurrency double-check under lock: verify no active break
        const activeUnderLock = await tx.attendanceBreak.findFirst({
          where: { userId, endedAt: null },
        });
        if (activeUnderLock) {
          throw new ConflictException(
            'Employee already has an active break. Please end the current break before starting another.',
          );
        }

        if (matchedBreakType.maxOccurrencesPerDay) {
          const count = await tx.attendanceBreak.count({
            where: {
              attendanceRecordId: record.id,
              breakTypeId: requestedCode,
            },
          });

          if (count >= matchedBreakType.maxOccurrencesPerDay) {
            throw new BadRequestException(
              `Maximum occurrences (${matchedBreakType.maxOccurrencesPerDay}) reached for break type "${requestedCode}".`,
            );
          }
        }

        return tx.attendanceBreak.create({
          data: {
            attendanceRecordId: record.id,
            userId,
            breakTypeId: requestedCode,
            startedAt: now,
            endedAt: null,
            paidDurationSeconds: 0,
            unpaidDurationSeconds: 0,
          },
        });
      });

      await this.auditService.logAudit({
        actorUserId: actorUserId ?? userId,
        action: AuditAction.CREATE,
        module: 'ATTENDANCE',
        entityType: 'AttendanceBreak',
        entityId: createdBreak.id,
        newValues: {
          userId,
          breakTypeId: requestedCode,
          startedAt: now.toISOString(),
        },
      });

      return createdBreak;
    } catch (error: any) {
      if (
        error instanceof ConflictException ||
        error instanceof BadRequestException ||
        error instanceof NotFoundException ||
        error instanceof ForbiddenException
      ) {
        throw error;
      }
      if (
        error.code === 'P2002' ||
        String(error.message).includes('unique_active_break_per_user') ||
        String(error.meta?.target).includes('unique_active_break_per_user') ||
        String(error.meta?.target).includes('active_break_user_id')
      ) {
        throw new ConflictException(
          'Concurrent active break detected. You already have an active break.',
        );
      }
      throw error;
    }
  }

  /**
   * Concludes an active break:
   * - Enforces active break prerequisite
   * - Computes paid and unpaid break duration chronologically against the shift's allowance
   * - Recalculates net working duration and attendance record totals
   */
  async endBreak(userId: string, dto: EndBreakDto = {}, actorUserId?: string) {
    const now = new Date();

    const activeBreak = await this.prisma.attendanceBreak.findFirst({
      where: { userId, endedAt: null },
      include: {
        attendanceRecord: true,
      },
    });

    if (!activeBreak) {
      throw new BadRequestException('No active break found to end.');
    }

    const record = activeBreak.attendanceRecord;
    const breakPolicy = parseBreakPolicySnapshot(record.breakPolicySnapshot);
    if (!breakPolicy) {
      throw new BadRequestException(
        'Break policy snapshot is invalid or missing.',
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      // Monotonic Level 3 -> 5 -> 7 -> 8 Lock Acquisition
      await this.calculationService.acquireHierarchyLocks(
        tx,
        record.id,
        userId,
        record.attendanceDate,
      );

      const currentBreak = await tx.attendanceBreak.findUniqueOrThrow({
        where: { id: activeBreak.id },
      });
      if (currentBreak.endedAt !== null) {
        throw new BadRequestException('Active break has already been concluded.');
      }

      const endedBreak = await tx.attendanceBreak.update({
        where: { id: activeBreak.id },
        data: {
          endedAt: now,
        },
      });

      const { record: updatedRecord, result: calcResult } =
        await this.calculationService.recalculateAndPersist(
          activeBreak.attendanceRecordId,
          { isReconciled: false, actorUserId, skipLocking: true },
          tx,
        );

      const allocation = calcResult.breakAllocations.find(
        (a) => a.breakId === activeBreak.id,
      );

      return {
        endedBreak: {
          ...endedBreak,
          paidDurationSeconds: allocation?.paidDurationSeconds ?? 0,
          unpaidDurationSeconds: allocation?.unpaidDurationSeconds ?? 0,
        },
        record: updatedRecord,
      };
    });

    await this.auditService.logAudit({
      actorUserId: actorUserId ?? userId,
      action: AuditAction.UPDATE,
      module: 'ATTENDANCE',
      entityType: 'AttendanceBreak',
      entityId: result.endedBreak.id,
      newValues: {
        userId,
        endedAt: now.toISOString(),
        paidDurationSeconds: result.endedBreak.paidDurationSeconds,
        unpaidDurationSeconds: result.endedBreak.unpaidDurationSeconds,
      },
    });

    return {
      break: result.endedBreak,
      record: {
        id: result.record.id,
        paidBreakDurationSeconds: result.record.paidBreakDurationSeconds,
        unpaidBreakDurationSeconds: result.record.unpaidBreakDurationSeconds,
        netWorkingDurationSeconds: result.record.netWorkingDurationSeconds,
      },
    };
  }
}
