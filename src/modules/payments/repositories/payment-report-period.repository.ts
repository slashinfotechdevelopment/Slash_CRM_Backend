import type { Prisma } from '../../../generated/prisma/client';
import { istDateStr, istDateValue } from '../guards/financial-periods.guard';

const start = (day: string) => new Date(day + 'T00:00:00.000+05:30');
const end = (day: string) => new Date(start(day).getTime() + 86_400_000);

export const collectionStatuses = ['CONFIRMED', 'REVERSED', 'BOUNCED'] as const;

export function collectionPeriod(from?: string, to?: string): Prisma.PaymentRecordWhereInput {
  const AND: Prisma.PaymentRecordWhereInput[] = [];
  if (from) AND.push({ OR: [
    { effectiveDate: { gte: istDateValue(from) } },
    { methodKind: 'CHEQUE', clearedAt: { gte: start(from) } },
  ] });
  if (to) AND.push({
    effectiveDate: { lte: istDateValue(to) },
    OR: [{ methodKind: { not: 'CHEQUE' } }, { clearedAt: null }, { clearedAt: { lt: end(to) } }],
  });
  return { AND };
}

type SettlementPeriod = {
  OR?: { effectiveDate?: Prisma.DateTimeNullableFilter | null; confirmedAt?: Prisma.DateTimeNullableFilter | null }[];
};

export function settlementPeriod(from?: string, to?: string): SettlementPeriod {
  if (!from && !to) return {};
  const today = istDateStr();
  const includeUndated = (!from || today >= from) && (!to || today <= to);
  return { OR: [
    { effectiveDate: { gte: from ? istDateValue(from) : undefined, lte: to ? istDateValue(to) : undefined } },
    { effectiveDate: null, confirmedAt: { gte: from ? start(from) : undefined, lt: to ? end(to) : undefined } },
    ...(includeUndated ? [{ effectiveDate: null, confirmedAt: null }] : []),
  ] };
}
