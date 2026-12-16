import { AttendanceSessionStatus } from '../../../generated/prisma/enums';
import { formatDateOnly, getAsiaKolkataDateString, parseDateOnly } from '../utils/attendance-calendar.util';
import { formatDayMonthYear, formatDayMonthYearText, formatTime12Hour, formatTimeRange } from '../utils/attendance-display.util';
import { parseBreakPolicySnapshot } from '../utils/attendance-break-policy.util';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AttendanceShiftQueryService } from './attendance-shift-query.service';

@Injectable()
export class AttendanceTodayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shiftsService: AttendanceShiftQueryService,
  ) {}

  /**
   * Retrieves today's full attendance snapshot for the authenticated employee.
   */
  async getTodayAttendance(userId: string) {
    const now = new Date();
    const localTodayStr = getAsiaKolkataDateString(now);

    // 1. Check for open active session or break
    const activeSession = await this.prisma.attendanceSession.findFirst({
      where: { userId, status: AttendanceSessionStatus.ACTIVE },
    });

    const activeBreak = await this.prisma.attendanceBreak.findFirst({
      where: { userId, endedAt: null },
    });

    // 2. Determine target record:
    // If active session exists, use its record; otherwise query by local today date
    let record: any = null;
    if (activeSession) {
      record = await this.prisma.attendanceRecord.findUnique({
        where: { id: activeSession.attendanceRecordId },
        include: {
          shiftDefinition: true,
          sessions: { orderBy: { rawCheckInAt: 'asc' } },
          breaks: { orderBy: { startedAt: 'asc' } },
        },
      });
    } else {
      const todayDate = parseDateOnly(localTodayStr);
      record = await this.prisma.attendanceRecord.findUnique({
        where: {
          unique_user_daily_attendance: {
            userId,
            attendanceDate: todayDate,
          },
        },
        include: {
          shiftDefinition: true,
          sessions: { orderBy: { rawCheckInAt: 'asc' } },
          breaks: { orderBy: { startedAt: 'asc' } },
        },
      });
    }

    const activeShift = await this.shiftsService.getEffectiveShiftForDate(
      userId,
      record ? record.attendanceDate : localTodayStr,
    );

    let recordBreakPolicy = record
      ? parseBreakPolicySnapshot(record.breakPolicySnapshot)
      : null;

    if (
      record &&
      (!recordBreakPolicy ||
        !recordBreakPolicy.breakTypes ||
        recordBreakPolicy.breakTypes.length === 0)
    ) {
      const shiftDef =
        record.shiftDefinition ||
        (await this.prisma.shiftDefinition.findUnique({
          where: { id: record.shiftDefinitionId },
        }));
      if (shiftDef?.breakPolicySnapshot) {
        const fresh = parseBreakPolicySnapshot(shiftDef.breakPolicySnapshot);
        if (fresh && fresh.breakTypes && fresh.breakTypes.length > 0) {
          recordBreakPolicy = fresh;
          await this.prisma.attendanceRecord
            .update({
              where: { id: record.id },
              data: { breakPolicySnapshot: shiftDef.breakPolicySnapshot },
            })
            .catch(() => null);
        }
      }
    }

    return {
      date: localTodayStr,
      dateFormatted: formatDayMonthYear(localTodayStr),
      dateDisplay: formatDayMonthYearText(localTodayStr),
      hasActiveSession: Boolean(activeSession),
      activeSession: activeSession
        ? {
          ...activeSession,
          checkInTimeFormatted: activeSession.rawCheckInAt
            ? formatTime12Hour(activeSession.rawCheckInAt)
            : null,
        }
        : null,
      hasActiveBreak: Boolean(activeBreak),
      activeBreak: activeBreak
        ? {
          ...activeBreak,
          startTimeFormatted: activeBreak.startedAt
            ? formatTime12Hour(activeBreak.startedAt)
            : null,
        }
        : null,
      record: record
        ? {
          id: record.id,
          attendanceDate: formatDateOnly(record.attendanceDate),
          date: formatDateOnly(record.attendanceDate),
          workDate: formatDateOnly(record.attendanceDate),
          rawAttendanceDate: record.attendanceDate,
          dateFormatted: formatDayMonthYear(record.attendanceDate),
          dateDisplay: formatDayMonthYearText(record.attendanceDate),
          attendanceDateFormatted: formatDayMonthYear(record.attendanceDate),
          attendanceDateDisplay: formatDayMonthYearText(record.attendanceDate),
          workDateFormatted: formatDayMonthYear(record.attendanceDate),
          workDateDisplay: formatDayMonthYearText(record.attendanceDate),
          attendanceDateYmd: formatDateOnly(record.attendanceDate),
          dateYmd: formatDateOnly(record.attendanceDate),
          workDateYmd: formatDateOnly(record.attendanceDate),
          attendanceDateDmy: formatDayMonthYear(record.attendanceDate),
          dateDmy: formatDayMonthYear(record.attendanceDate),
          workDateDmy: formatDayMonthYear(record.attendanceDate),
          status: record.status,
          grossWorkingDurationSeconds: record.grossWorkingDurationSeconds,
          paidBreakDurationSeconds: record.paidBreakDurationSeconds,
          unpaidBreakDurationSeconds: record.unpaidBreakDurationSeconds,
          netWorkingDurationSeconds: record.netWorkingDurationSeconds,
          verifiedOvertimeSeconds: record.verifiedOvertimeSeconds,
          sessions: record.sessions,
          breaks: record.breaks,
          breakPolicy: recordBreakPolicy,
        }
        : null,
      effectiveShift: activeShift
        ? {
          id: activeShift.shiftDefinition.id,
          code: activeShift.shiftDefinition.code,
          name: activeShift.shiftDefinition.name,
          startTime: activeShift.shiftDefinition.startTime,
          endTime: activeShift.shiftDefinition.endTime,
          startTimeFormatted: formatTime12Hour(
            activeShift.shiftDefinition.startTime,
          ),
          endTimeFormatted: formatTime12Hour(
            activeShift.shiftDefinition.endTime,
          ),
          timeRange: formatTimeRange(
            activeShift.shiftDefinition.startTime,
            activeShift.shiftDefinition.endTime,
          ),
          timeRangeDisplay: formatTimeRange(
            activeShift.shiftDefinition.startTime,
            activeShift.shiftDefinition.endTime,
          ),
          isOvernight: activeShift.shiftDefinition.isOvernight,
          allowMultipleSessions:
            activeShift.shiftDefinition.allowMultipleSessions,
        }
        : null,
    };
  }
}
