import type { BillingKind } from '../../../generated/prisma/enums';
import { D } from '../../quotations/utils/quotation-calculation.util';
import type { Tx } from '../../settings/services/settings-store.service';
import { statutory } from '../utils/billing-values.util';

type Claim = { lineId: string; total: string };

export async function scheduleCapacity(tx: Tx, agreementId: string, kind: BillingKind, exclude?: string) {
  const schedules = await tx.billingSchedule.findMany({ where: { agreementId, status: { in: ['ACTIVE', 'PAUSED'] },
    kind: statutory(kind) ? { in: ['INVOICE', 'BILL_OF_SUPPLY'] } : kind },
    select: { configuration: true, _count: { select: { occurrences: { where: {
      invoiceId: null, ...(exclude ? { id: { not: exclude } } : {}),
    } } } } } });
  const amounts = new Map<string, ReturnType<typeof D>>();
  for (const schedule of schedules) {
    const configuration = schedule.configuration as unknown as { allocations: Claim[] };
    for (const row of configuration.allocations) {
      amounts.set(row.lineId, D(amounts.get(row.lineId) ?? 0).plus(D(row.total).mul(schedule._count.occurrences)));
    }
  }
  return amounts;
}
