import { formatDateOnly } from './attendance-calendar.util';
import { formatDayMonthYear, formatDayMonthYearText, formatTime12Hour, formatTimeRange } from './attendance-display.util';

export function formatCorrectionRequest(req: any) {
    if (!req) return req;
    const rec = req.attendanceRecord;
    let mappedRecord = rec;
    if (rec && rec.attendanceDate) {
      const dmy = formatDayMonthYear(rec.attendanceDate);
      const dText = formatDayMonthYearText(rec.attendanceDate);
      const ymd = formatDateOnly(rec.attendanceDate);
      mappedRecord = {
        ...rec,
        attendanceDate: ymd,
        date: ymd,
        workDate: ymd,
        rawAttendanceDate: rec.attendanceDate,
        dateFormatted: dmy,
        dateDisplay: dText,
        attendanceDateFormatted: dmy,
        attendanceDateDisplay: dText,
        attendanceDateYmd: ymd,
        dateYmd: ymd,
        workDateYmd: ymd,
        attendanceDateDmy: dmy,
        dateDmy: dmy,
        workDateDmy: dmy,
      };
    }

    const requestedCheckInTimeFormatted = req.requestedCheckInAt
      ? formatTime12Hour(req.requestedCheckInAt)
      : null;
    const requestedCheckOutTimeFormatted = req.requestedCheckOutAt
      ? formatTime12Hour(req.requestedCheckOutAt)
      : null;
    const requestedTimeRange = formatTimeRange(
      req.requestedCheckInAt,
      req.requestedCheckOutAt,
    );

    return {
      ...req,
      attendanceRecord: mappedRecord,
      requestedCheckInTimeFormatted,
      requestedCheckOutTimeFormatted,
      requestedTimeRange,
      requestedTimeRangeDisplay: requestedTimeRange,
    };
  }
