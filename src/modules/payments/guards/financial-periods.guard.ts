import { ConflictException } from '@nestjs/common';
import { dateOnly } from '../../settings/utils/settings-input.util';
import type { Tx } from '../../settings/services/settings-store.service';

const istCalendar = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });

export function istDateStr(input?: Date | string | null): string {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) return input.trim();
  const date = input instanceof Date ? input : input ? new Date(input) : new Date();
  if (!Number.isFinite(date.getTime())) throw new ConflictException('Valid IST calendar date is required.');
  return istCalendar.format(date);
}

export function istDateValue(input?: Date | string | null): Date {
  return dateOnly(istDateStr(input), 'effective date');
}

/**
 * Ensures the given IST calendar date does not fall within a CLOSED financial period.
 */
export async function assertFinancialPeriodOpen(tx: Tx, dateInput?: Date | string | null) {
  const day = istDateStr(dateInput);
  const dayDate = dateOnly(day, 'posting date');
  const closed = await tx.financialPeriod.findFirst({
    where: { status: 'CLOSED', startsOn: { lte: dayDate }, endsOn: { gte: dayDate } },
    select: { id: true, code: true, fiscalYear: true, periodMonth: true },
  });
  if (closed) {
    throw new ConflictException(`Financial period "${closed.code}" is closed. Posting on ${day} requires authorized reopening.`);
  }
}
