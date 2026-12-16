import { bad, dateOnly, requiredText } from '../../settings/utils/settings-input.util';

export const dayMs = 86_400_000;
export const isoDay = (day: Date) => day.toISOString().slice(0, 10);
export const addDays = (day: Date, days: number) => new Date(day.getTime() + days * dayMs);
export const localTime = (value: unknown) => requiredText(value, 'local time', 5, /^(?:[01]\d|2[0-3]):[0-5]\d$/);

export function timezone(value: unknown) {
  const name = requiredText(value, 'time zone', 80, /^[\w+/-]+$/);
  try {
    return new Intl.DateTimeFormat('en', { timeZone: name }).resolvedOptions().timeZone;
  } catch {
    return bad('IANA time zone');
  }
}

function wallParts(instant: Date, zone: string) {
  const format = new Intl.DateTimeFormat('en-CA', { timeZone: zone, hourCycle: 'h23', year: 'numeric',
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  return Object.fromEntries(format.formatToParts(instant).map(part => [part.type, part.value]));
}

export function trainingDay(instant: Date, zone: string) {
  const { year, month, day } = wallParts(instant, zone);
  return dateOnly(year + '-' + month + '-' + day, 'local training date');
}

export function localInstant(day: Date, time: string, zone: string) {
  const wall = new Date(isoDay(day) + 'T' + time + ':00.000Z').getTime();
  const instants = new Set<number>();
  for (const sample of [-dayMs, 0, dayMs]) {
    const marker = wall + sample;
    const { year, month, day: date, hour, minute } = wallParts(new Date(marker), zone);
    const projected = Date.parse(year + '-' + month + '-' + date + 'T' + hour + ':' + minute + ':00Z');
    const candidate = wall - (projected - marker);
    const selected = wallParts(new Date(candidate), zone);
    if (selected.year + '-' + selected.month + '-' + selected.day === isoDay(day) &&
        selected.hour + ':' + selected.minute === time) instants.add(candidate);
  }
  if (instants.size !== 1) return bad('unambiguous local session time');
  return new Date([...instants][0]);
}
