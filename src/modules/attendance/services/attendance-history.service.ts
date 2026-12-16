import type { Prisma } from '../../../generated/prisma/client';
import { QueryAttendanceHistoryDto } from '../dto/query-attendance-history.dto';
import { formatDateOnly, parseDateOnly } from '../utils/attendance-calendar.util';
import { formatDayMonthYear, formatDayMonthYearText, formatTime12Hour, formatTimeRange } from '../utils/attendance-display.util';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { UserScopeService } from '../../users/services/user-scope.service';
import { AttendanceAccessService } from './attendance-access.service';

@Injectable()
export class AttendanceHistoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: AttendanceAccessService,
    private readonly usersService: UserScopeService,
  ) {}

  /**
   * Retrieves paginated attendance history for an employee, verifying supervisor data scopes.
   */
  async getAttendanceHistory(query: QueryAttendanceHistoryDto, actorUserId: string, actorUserType: string) {
    if (query.userId) {
      await this.accessService.assertSupervisorAccess(
        query.userId,
        actorUserId,
        actorUserType,
        'attendance.view',
      );
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const userScopeWhere = await this.usersService.buildDataScopeWhere(
      actorUserId,
      actorUserType,
      'attendance.view',
    );

    const where: Omit<Prisma.AttendanceRecordWhereInput, 'user' | 'attendanceDate'> & {
      user: Prisma.UserWhereInput;
      attendanceDate?: Prisma.DateTimeFilter<'AttendanceRecord'>;
    } = {
      user: userScopeWhere,
    };

    if (query.userId) {
      where.userId = query.userId;
    }

    if (query.search) {
      const searchTrim = query.search.trim();
      where.user = {
        AND: [
          where.user,
          {
            OR: [
              { name: { contains: searchTrim } },
              { email: { contains: searchTrim } },
              { userCode: { contains: searchTrim } },
              { employeeProfile: { designation: { contains: searchTrim } } },
            ],
          },
        ],
      };
    }

    if (query.departmentId) {
      where.user = {
        AND: [
          where.user,
          {
            departments: {
              some: {
                departmentId: query.departmentId,
              },
            },
          },
        ],
      };
    }

    if (query.startDate) {
      where.attendanceDate = {
        ...where.attendanceDate,
        gte: parseDateOnly(query.startDate),
      };
    }

    if (query.endDate) {
      where.attendanceDate = {
        ...where.attendanceDate,
        lte: parseDateOnly(query.endDate),
      };
    }

    if (query.status) {
      where.status = query.status;
    }

    const [total, records] = await Promise.all([
      this.prisma.attendanceRecord.count({ where }),
      this.prisma.attendanceRecord.findMany({
        where,
        skip,
        take: limit,
        orderBy: { attendanceDate: 'desc' },
        include: {
          shiftDefinition: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              userCode: true,
              employeeProfile: {
                select: { designation: true },
              },
              departments: {
                select: {
                  department: { select: { id: true, name: true, code: true } },
                },
              },
              profileMedia: {
                select: { id: true, fileUrl: true },
              },
            },
          },
          sessions: { orderBy: { rawCheckInAt: 'asc' } },
          breaks: { orderBy: { startedAt: 'asc' } },
        },
      }),
    ]);

    const items = records.map((rec) => {
      const dmy = formatDayMonthYear(rec.attendanceDate);
      const dText = formatDayMonthYearText(rec.attendanceDate);
      const ymd = formatDateOnly(rec.attendanceDate);

      const mappedSessions = rec.sessions.map((s) => ({
        ...s,
        checkInTimeFormatted: s.rawCheckInAt
          ? formatTime12Hour(s.rawCheckInAt)
          : null,
        checkOutTimeFormatted: s.rawCheckOutAt
          ? formatTime12Hour(s.rawCheckOutAt)
          : null,
        timeRange: formatTimeRange(s.rawCheckInAt, s.rawCheckOutAt),
      }));

      const mappedBreaks = rec.breaks.map((b) => ({
        ...b,
        startTimeFormatted: b.startedAt
          ? formatTime12Hour(b.startedAt)
          : null,
        endTimeFormatted: b.endedAt
          ? formatTime12Hour(b.endedAt)
          : null,
        timeRange: formatTimeRange(b.startedAt, b.endedAt),
      }));

      const firstSession = mappedSessions[0];
      const lastSession = mappedSessions[mappedSessions.length - 1];

      return {
        id: rec.id,
        userId: rec.userId,
        employeeId: rec.userId,
        employeeName: rec.user?.name ?? 'Unknown',
        employeeCode: rec.user?.userCode || null,
        employeeEmail: rec.user?.email || null,
        designation: rec.user?.employeeProfile?.designation || null,
        department: rec.user?.departments?.[0]?.department?.name || null,
        departmentId: rec.user?.departments?.[0]?.department?.id || null,
        avatarUrl: rec.user?.profileMedia?.fileUrl || null,
        attendanceDate: ymd,
        date: ymd,
        workDate: ymd,
        rawAttendanceDate: rec.attendanceDate,
        dateFormatted: dmy,
        dateDisplay: dText,
        attendanceDateFormatted: dmy,
        attendanceDateDisplay: dText,
        workDateFormatted: dmy,
        workDateDisplay: dText,
        attendanceDateYmd: ymd,
        dateYmd: ymd,
        workDateYmd: ymd,
        attendanceDateDmy: dmy,
        dateDmy: dmy,
        workDateDmy: dmy,
        status: rec.status,
        checkInTimeFormatted: firstSession?.checkInTimeFormatted || null,
        checkOutTimeFormatted: lastSession?.checkOutTimeFormatted || null,
        isCurrentlyActive: rec.sessions.some((s) => !s.rawCheckOutAt),
        grossWorkingDurationSeconds: rec.grossWorkingDurationSeconds,
        paidBreakDurationSeconds: rec.paidBreakDurationSeconds,
        unpaidBreakDurationSeconds: rec.unpaidBreakDurationSeconds,
        netWorkingDurationSeconds: rec.netWorkingDurationSeconds,
        verifiedOvertimeSeconds: rec.verifiedOvertimeSeconds,
        hasIntegrityAnomaly: rec.hasIntegrityAnomaly,
        shift: {
          id: rec.shiftDefinition.id,
          code: rec.shiftDefinition.code,
          name: rec.shiftDefinition.name,
          startTime: rec.shiftDefinition.startTime,
          endTime: rec.shiftDefinition.endTime,
          startTimeFormatted: formatTime12Hour(rec.shiftDefinition.startTime),
          endTimeFormatted: formatTime12Hour(rec.shiftDefinition.endTime),
          timeRange: formatTimeRange(
            rec.shiftDefinition.startTime,
            rec.shiftDefinition.endTime,
          ),
          timeRangeDisplay: formatTimeRange(
            rec.shiftDefinition.startTime,
            rec.shiftDefinition.endTime,
          ),
        },
        sessions: mappedSessions,
        breaks: mappedBreaks,
      };
    });

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }
}
