import { bad, dateOnly, integer } from '../../settings/utils/settings-input.util';

const dayMs = 86400000;
export const recurrenceUnits = ['DAY', 'WEEK', 'MONTH', 'QUARTER', 'YEAR'] as const;
export type RecurrenceUnit = typeof recurrenceUnits[number];

export function occurrenceDates(start: Date, end: Date, unit: RecurrenceUnit, interval: number): Date[] {
  if (end < start) bad('schedule date range');
  const dates: Date[] = [];
  for (let i = 0; i <= 366; i++) {
    const step = i * interval;
    let date: Date;
    if (unit === 'DAY' || unit === 'WEEK') date = new Date(start.getTime() + dayMs * (unit === 'WEEK' ? step * 7 : step));
    else {
      const months = unit === 'YEAR' ? step * 12 : unit === 'QUARTER' ? step * 3 : step;
      const first = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months, 1));
      const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
      first.setUTCDate(Math.min(last, start.getUTCDate()));
      date = first;
    }
    if (date > end) return dates;
    if (i === 366) bad('schedule range of at most 366 occurrences');
    dates.push(date);
  }
  return dates;
}

export const isoDay = (value: Date) => value.toISOString().slice(0, 10);
export const daysAfter = (date: Date, count: number) => isoDay(new Date(date.getTime() + dayMs * count));
export function boundary(rawStart: unknown, rawEnd: unknown, rawInterval: unknown) {
  const start = dateOnly(rawStart, 'schedule start');
  if (start.getUTCFullYear() < 2000 || start.getUTCFullYear() > 9900) bad('schedule start year');
  return { start, end: rawEnd === undefined ? start : dateOnly(rawEnd, 'schedule end'),
    interval: rawInterval === undefined ? 1 : integer(rawInterval, 'schedule interval', 1, 365) };
}
