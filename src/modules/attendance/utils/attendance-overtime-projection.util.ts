import { formatDateOnly } from './attendance-calendar.util';
import { formatDayMonthYear, formatDayMonthYearText, formatTime12Hour, formatTimeRange } from './attendance-display.util';

export function formatOvertimeRequest(req: any) {
    if (!req) return req;
    const requestedMinutes = Math.max(
      0,
      Math.floor(
        (new Date(req.endTime).getTime() - new Date(req.startTime).getTime()) /
          60000,
      ),
    );
    const startDmy = formatDayMonthYear(req.attendanceDate);
    const startText = formatDayMonthYearText(req.attendanceDate);
    const startYmd = formatDateOnly(req.attendanceDate);
    const startIso =
      req.attendanceDate instanceof Date
        ? req.attendanceDate.toISOString()
        : req.attendanceDate;

    const startTimeFormatted = formatTime12Hour(req.startTime);
    const endTimeFormatted = formatTime12Hour(req.endTime);
    const timeRange = formatTimeRange(req.startTime, req.endTime);

    const approvedMinutes =
      req.approvedDurationMinutes ?? req.approvedMinutes ?? null;

    return {
      ...req,
      attendanceDate: startYmd,
      date: startYmd,
      workDate: startYmd,
      rawAttendanceDate: req.attendanceDate,
      attendanceDateFormatted: startDmy,
      attendanceDateDisplay: startText,
      dateFormatted: startDmy,
      dateDisplay: startText,
      workDateFormatted: startDmy,
      workDateDisplay: startText,
      attendanceDateYmd: startYmd,
      attendanceDateIso: startIso,
      dateYmd: startYmd,
      workDateYmd: startYmd,
      attendanceDateDmy: startDmy,
      dateDmy: startDmy,
      workDateDmy: startDmy,
      startTimeFormatted,
      endTimeFormatted,
      timeRange,
      timeRangeDisplay: timeRange,
      requestedDurationMinutes: requestedMinutes,
      requestedMinutes,
      durationMinutes: requestedMinutes,
      duration: requestedMinutes,
      minutes: requestedMinutes,
      requestedDuration: requestedMinutes,
      requested_duration: requestedMinutes,
      requested_minutes: requestedMinutes,
      requested_duration_minutes: requestedMinutes,
      requestedDurationDisplay: `${requestedMinutes} mins`,
      approvedMinutes,
      approvedDurationMinutes: approvedMinutes,
      approvedDuration: approvedMinutes,
      approved_duration: approvedMinutes,
      approved_minutes: approvedMinutes,
      approvedDurationDisplay:
        approvedMinutes != null ? `${approvedMinutes} mins` : null,
    };
  }
