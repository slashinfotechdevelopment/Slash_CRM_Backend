import { formatDateOnly, parseDateOnly } from './attendance-calendar.util';
import { formatDateRange, formatDateRangeDisplay, formatDayMonthYear, formatDayMonthYearText } from './attendance-display.util';

export function formatWfhRecord(wfh: any) {
    if (!wfh) return wfh;
    const startDmy = formatDayMonthYear(wfh.startDate);
    const endDmy = formatDayMonthYear(wfh.endDate);
    const startText = formatDayMonthYearText(wfh.startDate);
    const endText = formatDayMonthYearText(wfh.endDate);
    const startYmd = formatDateOnly(wfh.startDate);
    const endYmd = formatDateOnly(wfh.endDate);
    const startIso =
      wfh.startDate instanceof Date
        ? wfh.startDate.toISOString()
        : wfh.startDate;
    const endIso =
      wfh.endDate instanceof Date ? wfh.endDate.toISOString() : wfh.endDate;

    const startMs = parseDateOnly(startYmd).getTime();
    const endMs = parseDateOnly(endYmd).getTime();
    const totalDays = Math.max(
      1,
      Math.round((endMs - startMs) / 86400000) + 1,
    );

    const dateRange = formatDateRange(wfh.startDate, wfh.endDate);
    const dateRangeDisplay = formatDateRangeDisplay(wfh.startDate, wfh.endDate);

    return {
      ...wfh,
      startDate: startYmd,
      endDate: endYmd,
      rawStartDate: wfh.startDate,
      rawEndDate: wfh.endDate,
      startDateFormatted: startDmy,
      endDateFormatted: endDmy,
      startDateDisplay: startText,
      endDateDisplay: endText,
      startDateYmd: startYmd,
      endDateYmd: endYmd,
      startDateDmy: startDmy,
      endDateDmy: endDmy,
      startDateIso: startIso,
      endDateIso: endIso,
      dateRange,
      dateRangeDisplay,
      dateRangeText: `${startDmy} to ${endDmy}`,
      date: startYmd,
      dateDmy: startDmy,
      dateDisplay: startText,
      totalDays,
      daysCount: totalDays,
      durationDays: totalDays,
    };
  }
