import { Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import { AuditAction, RecordStatus, WorkCalendarScope } from '../../../generated/prisma/enums';
import { Prisma } from '../../../generated/prisma/client';
import { CreateHolidayDto } from '../dto/create-holiday.dto';
import { computeScopeKey, parseDateOnly, formatDateOnly } from '../utils/leave.util';
import { UpdateHolidayDto } from '../dto/update-holiday.dto';
import { QueryHolidaysDto } from '../dto/query-leave.dto';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';

@Injectable()
export class LeaveHolidayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Creates a calendar holiday with deterministic scopeKey.
   */
  async createHoliday(dto: CreateHolidayDto, actorUserId: string) {
    const holidayDate = parseDateOnly(dto.date);
    const year = dto.year ?? holidayDate.getUTCFullYear();
    const scopeType = dto.scopeType ?? WorkCalendarScope.GLOBAL;
    const { scopeKey, scopeValue } = computeScopeKey(
      scopeType,
      dto.departmentId,
      dto.location,
    );

    const existing = await this.prisma.holiday.findUnique({
      where: {
        unique_holiday_date_scope: {
          date: holidayDate,
          scopeKey,
        },
      },
    });

    if (existing) {
      throw new ConflictException(
        `A holiday named "${existing.name}" is already scheduled on ${dto.date}.`,
      );
    }

    const holiday = await this.prisma.holiday.create({
      data: {
        name: dto.name.trim(),
        date: holidayDate,
        year,
        description: dto.description?.trim() || null,
        isOptional: dto.isOptional ?? false,
        status: RecordStatus.ACTIVE,
        scopeType,
        scopeValue,
        scopeKey,
        departmentId: dto.departmentId ?? null,
        location: dto.location?.trim() || null,
      },
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.CREATE,
      module: 'leave',
      entityType: 'Holiday',
      entityId: holiday.id,
      newValues: holiday,
    });

    return holiday;
  }

  /**
   * Retrieves holidays filtered by year and scope, including 1-click Google Calendar add links.
   */
  async getHolidays(query: QueryHolidaysDto) {
    const where: Prisma.HolidayWhereInput = {
      status: RecordStatus.ACTIVE,
    };

    if (query.year) {
      where.year = query.year;
    }
    if (query.scopeType) {
      where.scopeType = query.scopeType;
    }
    if (query.departmentId) {
      where.departmentId = query.departmentId;
    }
    if (query.location) {
      where.location = query.location;
    }

    const holidays = await this.prisma.holiday.findMany({
      where,
      orderBy: { date: 'asc' },
      include: { department: true },
    });

    return holidays.map((h) => {
      const ymd = formatDateOnly(h.date);
      const cleanDate = ymd.replace(/-/g, '');
      const nextDay = new Date(h.date);
      nextDay.setDate(nextDay.getDate() + 1);
      const nextYmd = formatDateOnly(nextDay).replace(/-/g, '');

      // Official Google Calendar 1-click event link
      const googleCalendarUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
        h.name,
      )}&dates=${cleanDate}/${nextYmd}&details=${encodeURIComponent(
        h.description || 'Public Company Holiday',
      )}&location=${encodeURIComponent(h.location || 'Company Wide')}`;

      return {
        ...h,
        dateFormatted: ymd,
        googleCalendarUrl,
      };
    });
  }

  /**
   * Updates an existing holiday (e.g. adjust date, description, or pass/toggle active status).
   */
  async updateHoliday(id: string, dto: UpdateHolidayDto, actorUserId: string) {
    const existing = await this.prisma.holiday.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(
        'The specified holiday could not be found or has already been removed.',
      );
    }

    const updateData: Prisma.HolidayUpdateInput = {};

    if (dto.name !== undefined) updateData.name = dto.name.trim();
    if (dto.description !== undefined) updateData.description = dto.description?.trim() || null;
    if (dto.isOptional !== undefined) updateData.isOptional = dto.isOptional;
    if (dto.status !== undefined) updateData.status = dto.status;

    let targetDate = existing.date;
    if (dto.date !== undefined) {
      targetDate = parseDateOnly(dto.date);
      updateData.date = targetDate;
      updateData.year = dto.year ?? targetDate.getUTCFullYear();
    } else if (dto.year !== undefined) {
      updateData.year = dto.year;
    }

    if (
      dto.scopeType !== undefined ||
      dto.departmentId !== undefined ||
      dto.location !== undefined ||
      dto.date !== undefined
    ) {
      const scopeType = dto.scopeType ?? existing.scopeType;
      const deptId = dto.departmentId !== undefined ? dto.departmentId : existing.departmentId;
      const loc = dto.location !== undefined ? dto.location : existing.location;
      const { scopeKey, scopeValue } = computeScopeKey(scopeType, deptId || undefined, loc || undefined);

      // Check collision if date/scope changed
      if (scopeKey !== existing.scopeKey || targetDate.getTime() !== existing.date.getTime()) {
        const collision = await this.prisma.holiday.findUnique({
          where: {
            unique_holiday_date_scope: {
              date: targetDate,
              scopeKey,
            },
          },
        });
        if (collision && collision.id !== id) {
          throw new ConflictException(
            `Another holiday named "${collision.name}" already exists on ${formatDateOnly(targetDate)} for this scope.`,
          );
        }
      }

      updateData.scopeType = scopeType;
      updateData.scopeKey = scopeKey;
      updateData.scopeValue = scopeValue;
      updateData.department = deptId ? { connect: { id: deptId } } : { disconnect: true };
      updateData.location = loc ? loc.trim() : null;
    }

    const updated = await this.prisma.holiday.update({
      where: { id },
      data: updateData,
      include: { department: true },
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.UPDATE,
      module: 'leave',
      entityType: 'Holiday',
      entityId: id,
      oldValues: existing,
      newValues: updated,
    });

    return updated;
  }

  /**
   * Soft-deletes / removes a holiday.
   */
  async deleteHoliday(id: string, actorUserId: string) {
    const holiday = await this.prisma.holiday.findUnique({ where: { id } });
    if (!holiday) {
      throw new NotFoundException(
        'The specified holiday could not be found or has already been removed.',
      );
    }

    await this.prisma.holiday.delete({ where: { id } });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.DELETE,
      module: 'leave',
      entityType: 'Holiday',
      entityId: id,
      oldValues: holiday,
    });

    return { message: `Holiday "${holiday.name}" has been successfully removed.` };
  }
}
