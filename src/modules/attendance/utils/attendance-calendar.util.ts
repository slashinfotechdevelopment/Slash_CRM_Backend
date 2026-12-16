import { BadRequestException } from '@nestjs/common';

/**
 * Normalizes any valid calendar date string (YYYY-MM-DD or ISO 8601) or Date object
 * to UTC midnight Date (YYYY-MM-DDT00:00:00.000Z) to ensure reliable @db.Date storage.
 */
export function parseDateOnly(dateInput: string | Date): Date {
  if (dateInput instanceof Date) {
    if (isNaN(dateInput.getTime())) {
      throw new BadRequestException('Invalid Date instance provided');
    }
    const year = dateInput.getUTCFullYear();
    const month = String(dateInput.getUTCMonth() + 1).padStart(2, '0');
    const day = String(dateInput.getUTCDate()).padStart(2, '0');
    return new Date(`${year}-${month}-${day}T00:00:00.000Z`);
  }

  if (typeof dateInput === 'string') {
    const trimmed = dateInput.trim();
    const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) {
      throw new BadRequestException(
        `Invalid calendar date format "${dateInput}". Expected YYYY-MM-DD.`,
      );
    }
    const [_, yearStr, monthStr, dayStr] = match;
    const month = parseInt(monthStr, 10);
    const day = parseInt(dayStr, 10);

    if (month < 1 || month > 12 || day < 1 || day > 31) {
      throw new BadRequestException(
        `Invalid calendar date values in "${dateInput}".`,
      );
    }

    const d = new Date(`${yearStr}-${monthStr}-${dayStr}T00:00:00.000Z`);
    if (isNaN(d.getTime())) {
      throw new BadRequestException(`Malformed date: "${dateInput}".`);
    }
    return d;
  }

  throw new BadRequestException('Invalid date input: must be string or Date');
}

/**
 * Formats a Date object to YYYY-MM-DD string.
 */
export function formatDateOnly(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Resolves the calendar date (YYYY-MM-DD) for a given UTC Date in the Asia/Kolkata timezone (+05:30).
 */
export function getAsiaKolkataDateString(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

/**
 * Resolves the 24-hour time (HH:mm) for a given UTC Date in the Asia/Kolkata timezone (+05:30).
 */
export function getAsiaKolkataTimeString(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return formatter.format(date);
}

/**
 * Constructs a UTC Date object representing a specific calendar date and time in Asia/Kolkata (+05:30).
 * If isNextDay is true, advances the calendar date by one day (used for overnight shift scheduled ends).
 */
export function createAsiaKolkataDateTime(
  calendarDateStr: string,
  timeStr: string,
  isNextDay: boolean = false,
): Date {
  const baseDate = parseDateOnly(calendarDateStr);
  if (isNextDay) {
    baseDate.setUTCDate(baseDate.getUTCDate() + 1);
  }
  const datePart = formatDateOnly(baseDate);
  const trimmedTime = timeStr.trim();
  const timeFormatted =
    trimmedTime.length === 5 ? `${trimmedTime}:00` : trimmedTime;
  return new Date(`${datePart}T${timeFormatted}+05:30`);
}

/**
 * Returns the calendar date string for the day preceding dateStr (YYYY-MM-DD).
 */
export function getPreviousDayString(dateStr: string): string {
  const d = parseDateOnly(dateStr);
  d.setUTCDate(d.getUTCDate() - 1);
  return formatDateOnly(d);
}

/**
 * Returns the calendar date string for the day following dateStr (YYYY-MM-DD).
 */
export function getNextDayString(dateStr: string): string {
  const d = parseDateOnly(dateStr);
  d.setUTCDate(d.getUTCDate() + 1);
  return formatDateOnly(d);
}
