import { BadRequestException } from '@nestjs/common';
import { choice, dateOnly } from '../../settings/utils/settings-input.util';
import type { Tx } from '../../settings/services/settings-store.service';

export const presets = ['today', 'yesterday', 'this-week', 'last-week', 'this-month', 'last-month',
  'this-quarter', 'this-year', 'financial-year', 'custom'] as const;
const dayMs = 86400000;
const shift = (date: Date, days: number) => new Date(date.getTime() + days * dayMs);
const midnight = (year: number, month: number, day = 1) => new Date(Date.UTC(year, month, day));
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
type Range = { gte: Date; lt: Date };

function formatter(timeZone: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
}

function localWallTime(clock: Intl.DateTimeFormat, instant: Date) {
  const parts = Object.fromEntries(clock.formatToParts(instant).map(part => [part.type, Number(part.value)]));
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
}

function instantBoundary(clock: Intl.DateTimeFormat, date: Date) {
  const target = date.getTime();
  // Find the first millisecond in the requested local day, including days whose midnight is skipped.
  let low = target - 36 * 3600000;
  let high = target + 36 * 3600000;
  while (high - low > 1) {
    const midpoint = Math.floor((low + high) / 2);
    if (localWallTime(clock, new Date(midpoint)) < target) low = midpoint;
    else high = midpoint;
  }
  return new Date(high);
}

export function insightPeriod(input: Record<string, unknown>, timezone: string, month: number, day: number, now = new Date()) {
  const preset = input.period === undefined ? 'this-month' : choice(input.period, presets, 'period');
  if (preset !== 'custom' && (input.from !== undefined || input.to !== undefined))
    throw new BadRequestException('Choose a custom period to set dates.');
  const clock = formatter(timezone);
  const local = new Date(localWallTime(clock, now));
  const year = local.getUTCFullYear(), m = local.getUTCMonth();
  const today = midnight(year, m, local.getUTCDate());
  const week = shift(today, -((today.getUTCDay() + 6) % 7));
  const fiscalYear = today < midnight(year, month - 1, day) ? year - 1 : year;
  const quarter = m - m % 3;
  const currentPeriods = {
    today: [today, shift(today, 1), shift(today, -1)],
    yesterday: [shift(today, -1), today, shift(today, -2)],
    'this-week': [week, shift(week, 7), shift(week, -7)],
    'last-week': [shift(week, -7), week, shift(week, -14)],
    'this-month': [midnight(year, m), midnight(year, m + 1), midnight(year, m - 1)],
    'last-month': [midnight(year, m - 1), midnight(year, m), midnight(year, m - 2)],
    'this-quarter': [midnight(year, quarter), midnight(year, quarter + 3), midnight(year, quarter - 3)],
    'this-year': [midnight(year, 0), midnight(year + 1, 0), midnight(year - 1, 0)],
    'financial-year': [midnight(fiscalYear, month - 1, day), midnight(fiscalYear + 1, month - 1, day),
      midnight(fiscalYear - 1, month - 1, day)],
  };
  const [from, end, prior] = preset === 'custom'
    ? [dateOnly(input.from, 'from date'), shift(dateOnly(input.to, 'to date'), 1), undefined]
    : currentPeriods[preset];
  const length = (end.getTime() - from.getTime()) / dayMs;
  if (length < 1 || length > 366) throw new BadRequestException('Choose 1 to 366 calendar days.');
  const previous = prior ?? shift(from, -length);
  const dates: Range = { gte: from, lt: end };
  const previousDates: Range = { gte: previous, lt: from };
  const timestamps = (range: Range): Range => ({
    gte: instantBoundary(clock, range.gte), lt: instantBoundary(clock, range.lt),
  });
  return {
    timezone, today, now, dateLabel: (instant: Date) => isoDay(new Date(localWallTime(clock, instant))), dates, previousDates, toTimestamps: timestamps, timestamps: timestamps(dates), previousTimestamps: timestamps(previousDates),
    labels: { from: isoDay(from), to: isoDay(shift(end, -1)), previousFrom: isoDay(previous), previousTo: isoDay(shift(from, -1)) },
  };
}

export type InsightPeriod = ReturnType<typeof insightPeriod>;

export async function configuredPeriod(tx: Tx, input: Record<string, unknown>) {
  const general = await tx.organizationGeneralSettings.findUnique({ where: { profileId: 1 }, select: { timezone: true } });
  const finance = await tx.organizationFinanceSettings.findUnique({
    where: { profileId: 1 }, select: { fiscalMonth: true, fiscalDay: true },
  });
  return insightPeriod(input, general?.timezone ?? 'Asia/Kolkata', finance?.fiscalMonth ?? 4, finance?.fiscalDay ?? 1);
}
