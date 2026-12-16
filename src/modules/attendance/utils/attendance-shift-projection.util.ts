import { formatDateOnly } from './attendance-calendar.util';
import { formatDateRange, formatDateRangeDisplay, formatDayMonthYear, formatDayMonthYearText, formatTime12Hour, formatTimeRange } from './attendance-display.util';
import { parseBreakPolicySnapshot } from './attendance-break-policy.util';

/**
   * Formats shift definition with human-readable 12-hour time and range.
   */
export function formatShiftDefinition(shift: any) {
    if (!shift) return shift;
    const startTimeFormatted = formatTime12Hour(shift.startTime);
    const endTimeFormatted = formatTime12Hour(shift.endTime);
    const timeRange = formatTimeRange(shift.startTime, shift.endTime);
    return {
      ...shift,
      startTimeFormatted,
      endTimeFormatted,
      timeRange,
      timeRangeDisplay: timeRange,
      breakPolicy: shift.breakPolicySnapshot
        ? parseBreakPolicySnapshot(shift.breakPolicySnapshot)
        : shift.breakPolicy
          ? parseBreakPolicySnapshot(shift.breakPolicy)
          : undefined,
    };
  }

/**
   * Formats employee shift assignment with human-readable days-month-year date formats.
   */
export function formatShiftAssignment(assignment: any) {
    if (!assignment) return assignment;
    const startDmy = formatDayMonthYear(assignment.startDate);
    const endDmy = assignment.endDate
      ? formatDayMonthYear(assignment.endDate)
      : null;
    const startText = formatDayMonthYearText(assignment.startDate);
    const endText = assignment.endDate
      ? formatDayMonthYearText(assignment.endDate)
      : 'Ongoing';
    const startYmd = formatDateOnly(assignment.startDate);
    const endYmd = assignment.endDate
      ? formatDateOnly(assignment.endDate)
      : null;

    const dateRange = formatDateRange(assignment.startDate, assignment.endDate);
    const dateRangeDisplay = formatDateRangeDisplay(
      assignment.startDate,
      assignment.endDate,
    );

    const shiftDef = assignment.shiftDefinition
      ? formatShiftDefinition(assignment.shiftDefinition)
      : undefined;

    return {
      ...assignment,
      startDate: startYmd,
      endDate: endYmd,
      rawStartDate: assignment.startDate,
      rawEndDate: assignment.endDate,
      startDateFormatted: startDmy,
      endDateFormatted: endDmy,
      startDateDisplay: startText,
      endDateDisplay: endText,
      startDateYmd: startYmd,
      endDateYmd: endYmd,
      startDateDmy: startDmy,
      endDateDmy: endDmy,
      dateRange,
      dateRangeDisplay,
      dateRangeText: endDmy
        ? `${startDmy} to ${endDmy}`
        : `${startDmy} to Ongoing`,
      shiftDefinition: shiftDef,
    };
  }
