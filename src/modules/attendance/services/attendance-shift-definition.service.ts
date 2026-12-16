import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { AuditAction } from '../../../generated/prisma/enums';
import { CreateShiftDefinitionDto } from '../dto/create-shift-definition.dto';
import { UpdateShiftDefinitionDto } from '../dto/update-shift-definition.dto';
import { getAsiaKolkataDateString, parseDateOnly } from '../utils/attendance-calendar.util';
import { parseBreakPolicySnapshot, validateAndNormalizeBreakPolicy } from '../utils/attendance-break-policy.util';

function parseTimeToMinutes(timeStr: string): number {
  const parts = timeStr.split(':');
  if (parts.length !== 2) return NaN;
  const hours = parseInt(parts[0], 10);
  const minutes = parseInt(parts[1], 10);
  return hours * 60 + minutes;
}

@Injectable()
export class AttendanceShiftDefinitionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Creates a new ShiftDefinition with validated timing, thresholds, and break policy snapshot.
   */
  async createShiftDefinition(
    dto: CreateShiftDefinitionDto,
    actorUserId?: string,
  ) {
    const startMins = parseTimeToMinutes(dto.startTime);
    const endMins = parseTimeToMinutes(dto.endTime);
    const isOvernight = Boolean(dto.isOvernight);

    if (isNaN(startMins) || isNaN(endMins)) {
      throw new BadRequestException('Invalid startTime or endTime format. Expected HH:mm.');
    }

    if (!isOvernight && startMins >= endMins) {
      throw new BadRequestException(
        'For regular shifts, startTime must be earlier than endTime. For overnight shifts crossing midnight, specify isOvernight: true.',
      );
    }

    const halfDay = dto.halfDayThresholdMinutes ?? 240;
    const fullDay = dto.fullDayThresholdMinutes ?? 480;
    const overtime = dto.overtimeThresholdMinutes ?? 540;

    if (halfDay >= fullDay) {
      throw new BadRequestException(
        'halfDayThresholdMinutes must be strictly less than fullDayThresholdMinutes.',
      );
    }

    if (fullDay > overtime) {
      throw new BadRequestException(
        'fullDayThresholdMinutes must be less than or equal to overtimeThresholdMinutes.',
      );
    }

    const breakPolicyInput =
      dto.breakPolicy ||
      dto.breakPolicySnapshot ||
      (dto.allowedBreakTypes !== undefined ||
      dto.breakTypes !== undefined ||
      dto.paidBreakAllowance !== undefined ||
      dto.paidAllowanceMinutes !== undefined
        ? {
            paidAllowanceMinutes:
              dto.paidAllowanceMinutes ?? dto.paidBreakAllowance ?? 60,
            breakTypes: dto.allowedBreakTypes ?? dto.breakTypes ?? [],
          }
        : undefined);

    const { normalizedPolicy, snapshotString } = validateAndNormalizeBreakPolicy(
      breakPolicyInput,
    );

    const existingCode = await this.prisma.shiftDefinition.findUnique({
      where: { code: dto.code },
    });
    if (existingCode) {
      throw new ConflictException(
        `A shift definition with code "${dto.code}" already exists.`,
      );
    }

    const shift = await this.prisma.shiftDefinition.create({
      data: {
        code: dto.code.trim().toUpperCase(),
        name: dto.name.trim(),
        startTime: dto.startTime.trim(),
        endTime: dto.endTime.trim(),
        isOvernight,
        gracePeriodMinutes: dto.gracePeriodMinutes ?? 15,
        halfDayThresholdMinutes: halfDay,
        fullDayThresholdMinutes: fullDay,
        overtimeThresholdMinutes: overtime,
        allowMultipleSessions: Boolean(dto.allowMultipleSessions),
        autoCloseGraceMinutes: dto.autoCloseGraceMinutes ?? 30,
        breakPolicySnapshot: snapshotString,
      },
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.CREATE,
      module: 'ATTENDANCE',
      entityType: 'ShiftDefinition',
      entityId: shift.id,
      newValues: {
        code: shift.code,
        name: shift.name,
        startTime: shift.startTime,
        endTime: shift.endTime,
        isOvernight: shift.isOvernight,
      },
    });

    return {
      ...shift,
      breakPolicy: normalizedPolicy,
    };
  }

  /**
   * Updates an existing shift definition.
   */
  async updateShiftDefinition(
    id: string,
    dto: UpdateShiftDefinitionDto,
    actorUserId?: string,
  ) {
    const current = await this.prisma.shiftDefinition.findUnique({
      where: { id },
    });

    if (!current) {
      throw new NotFoundException(`Shift definition with ID "${id}" not found.`);
    }

    if (dto.code && dto.code !== current.code) {
      const codeExists = await this.prisma.shiftDefinition.findUnique({
        where: { code: dto.code.trim().toUpperCase() },
      });
      if (codeExists) {
        throw new ConflictException(
          `Shift definition with code "${dto.code}" already exists.`,
        );
      }
    }

    const startTime = dto.startTime ?? current.startTime;
    const endTime = dto.endTime ?? current.endTime;
    const isOvernight =
      dto.isOvernight !== undefined ? Boolean(dto.isOvernight) : current.isOvernight;

    const startMins = parseTimeToMinutes(startTime);
    const endMins = parseTimeToMinutes(endTime);

    if (!isOvernight && startMins >= endMins) {
      throw new BadRequestException(
        'For regular shifts, startTime must be earlier than endTime. For overnight shifts crossing midnight, specify isOvernight: true.',
      );
    }

    const halfDay = dto.halfDayThresholdMinutes ?? current.halfDayThresholdMinutes;
    const fullDay = dto.fullDayThresholdMinutes ?? current.fullDayThresholdMinutes;
    const overtime = dto.overtimeThresholdMinutes ?? current.overtimeThresholdMinutes;

    if (halfDay >= fullDay) {
      throw new BadRequestException(
        'halfDayThresholdMinutes must be strictly less than fullDayThresholdMinutes.',
      );
    }

    if (fullDay > overtime) {
      throw new BadRequestException(
        'fullDayThresholdMinutes must be less than or equal to overtimeThresholdMinutes.',
      );
    }

    let snapshotString = current.breakPolicySnapshot;
    let normalizedPolicy = parseBreakPolicySnapshot(current.breakPolicySnapshot);

    const breakPolicyInput =
      dto.breakPolicy ||
      dto.breakPolicySnapshot ||
      (dto.allowedBreakTypes !== undefined ||
      dto.breakTypes !== undefined ||
      dto.paidBreakAllowance !== undefined ||
      dto.paidAllowanceMinutes !== undefined
        ? {
            paidAllowanceMinutes:
              dto.paidAllowanceMinutes ?? dto.paidBreakAllowance ?? 60,
            breakTypes: dto.allowedBreakTypes ?? dto.breakTypes ?? [],
          }
        : undefined);

    if (breakPolicyInput) {
      const parsed = validateAndNormalizeBreakPolicy(breakPolicyInput);
      snapshotString = parsed.snapshotString;
      normalizedPolicy = parsed.normalizedPolicy;
    }

    const updated = await this.prisma.shiftDefinition.update({
      where: { id },
      data: {
        code: dto.code ? dto.code.trim().toUpperCase() : undefined,
        name: dto.name ? dto.name.trim() : undefined,
        startTime,
        endTime,
        isOvernight,
        gracePeriodMinutes: dto.gracePeriodMinutes ?? undefined,
        halfDayThresholdMinutes: halfDay,
        fullDayThresholdMinutes: fullDay,
        overtimeThresholdMinutes: overtime,
        allowMultipleSessions:
          dto.allowMultipleSessions !== undefined
            ? Boolean(dto.allowMultipleSessions)
            : undefined,
        autoCloseGraceMinutes: dto.autoCloseGraceMinutes ?? undefined,
        breakPolicySnapshot: snapshotString,
      },
    });

    if (breakPolicyInput && snapshotString) {
      try {
        const todayDate = parseDateOnly(getAsiaKolkataDateString());
        const activeRecords = await this.prisma.attendanceRecord.findMany({
          where: {
            shiftDefinitionId: id,
            attendanceDate: todayDate,
          },
          select: { id: true, breakPolicySnapshot: true },
        });

        for (const ar of activeRecords) {
          const bp = parseBreakPolicySnapshot(ar.breakPolicySnapshot);
          if (!bp || !bp.breakTypes || bp.breakTypes.length === 0) {
            await this.prisma.attendanceRecord.update({
              where: { id: ar.id },
              data: { breakPolicySnapshot: snapshotString },
            });
          }
        }
      } catch {
        // Non-blocking snapshot sync
      }
    }

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.UPDATE,
      module: 'ATTENDANCE',
      entityType: 'ShiftDefinition',
      entityId: id,
      oldValues: {
        code: current.code,
        name: current.name,
        startTime: current.startTime,
        endTime: current.endTime,
      },
      newValues: {
        code: updated.code,
        name: updated.name,
        startTime: updated.startTime,
        endTime: updated.endTime,
      },
    });

    return {
      ...updated,
      breakPolicy: normalizedPolicy,
    };
  }

  /**
   * Deletes a shift definition if it is not currently referenced by any shift assignments
   * or historical attendance records.
   */
  async deleteShiftDefinition(id: string, actorUserId?: string) {
    const shift = await this.prisma.shiftDefinition.findUnique({
      where: { id },
      include: {
        assignments: { take: 1 },
        attendanceRecords: { take: 1 },
      },
    });

    if (!shift) {
      throw new NotFoundException(`Shift definition with ID "${id}" not found.`);
    }

    if (shift.assignments.length > 0) {
      throw new BadRequestException(
        'Cannot delete shift definition: It is currently assigned to one or more employees.',
      );
    }

    if (shift.attendanceRecords.length > 0) {
      throw new BadRequestException(
        'Cannot delete shift definition: Historical attendance records are linked to this shift.',
      );
    }

    await this.prisma.shiftDefinition.delete({ where: { id } });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.DELETE,
      module: 'ATTENDANCE',
      entityType: 'ShiftDefinition',
      entityId: id,
      oldValues: { code: shift.code, name: shift.name },
    });

    return { success: true, message: `Shift definition "${shift.code}" deleted.` };
  }
}
