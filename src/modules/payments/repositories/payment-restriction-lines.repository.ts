import type { Prisma } from '../../../generated/prisma/client';
import type { Tx } from '../../settings/services/settings-store.service';
import { withoutChequeHold } from './payment-cheque-hold.repository';
import { apportion, D } from '../utils/payment-values.util';

type Decimal = ReturnType<typeof D>;
type Agreement = { id: string; lines: { id: string; total: Decimal; reduction: Decimal }[] };
const creditEvent = (type: string) => type === 'ALLOCATE' || type === 'ADVANCE_APPLY';

export async function collectedForAgreementLines(tx: Tx, agreements: Agreement[], selected: Set<string>, cutoff: Date) {
  if (!selected.size) return D();
  const eligible: Prisma.PaymentRecordWhereInput = {
    status: 'CONFIRMED', isSimulated: false, confirmedAt: { not: null },
    effectiveDate: { lte: cutoff }, ...withoutChequeHold,
    OR: [{ methodKind: { not: 'CHEQUE' } }, { clearedAt: { lte: cutoff } }],
  };
  const [invoices, linked] = await Promise.all([
    tx.billingInvoice.findMany({
      where: { status: 'ISSUED', kind: { in: ['INVOICE', 'BILL_OF_SUPPLY', 'DEBIT_NOTE'] },
        claims: { some: { lineId: { in: [...selected] } } } },
      select: { id: true, claims: { orderBy: { lineId: 'asc' }, select: { lineId: true, total: true } } },
    }),
    tx.paymentRecord.findMany({
      where: { ...eligible, agreementId: { in: agreements.map(row => row.id) } },
      select: { id: true, agreementId: true, amount: true,
        allocations: { where: { effectiveDate: { lte: cutoff } }, select: { eventType: true, amount: true } },
        refunds: { where: { status: 'DISBURSED', effectiveDate: { lte: cutoff } }, select: { amount: true } } },
    }),
  ]);
  const allocations = await tx.paymentAllocation.findMany({
    where: { invoiceId: { in: invoices.map(row => row.id) }, payment: eligible, effectiveDate: { lte: cutoff } },
    select: { invoiceId: true, paymentId: true, eventType: true, amount: true },
  });
  // Net each payment against each invoice before splitting to prevent rounding more than once.
  const onInvoice = new Map<string, Map<string, Decimal>>();
  for (const event of allocations) {
    const payments = onInvoice.get(event.invoiceId) ?? new Map<string, Decimal>();
    const previous = payments.get(event.paymentId) ?? D();
    payments.set(event.paymentId, creditEvent(event.eventType) ? previous.plus(event.amount) : previous.minus(event.amount));
    onInvoice.set(event.invoiceId, payments);
  }
  const share = (amount: Decimal, lines: { id: string; weight: Decimal }[]) => {
    if (amount.lte(0) || !lines.some(line => line.weight.gt(0))) return D();
    const slices = apportion(amount, lines.map(line => line.weight));
    return lines.reduce((sum, line, index) => selected.has(line.id) ? sum.plus(slices[index]) : sum, D());
  };
  let paid = D();
  for (const invoice of invoices) {
    const lines = invoice.claims.map(claim => ({ id: claim.lineId, weight: D(claim.total) }));
    for (const amount of onInvoice.get(invoice.id)?.values() ?? []) paid = paid.plus(share(amount, lines));
  }
  const byId = new Map(agreements.map(row => [row.id, row]));
  for (const payment of linked) {
    const agreement = payment.agreementId && byId.get(payment.agreementId);
    if (!agreement) continue;
    const netApplied = payment.allocations.reduce((sum, event) =>
      creditEvent(event.eventType) ? sum.plus(event.amount) : sum.minus(event.amount), D());
    const unallocated = payment.refunds.reduce((sum, refund) => sum.minus(refund.amount), D(payment.amount).minus(netApplied));
    const lines = agreement.lines.map(line => ({ id: line.id, weight: D(line.total).gt(line.reduction) ? D(line.total).minus(line.reduction) : D() }));
    paid = paid.plus(share(unallocated, lines));
  }
  return paid;
}
