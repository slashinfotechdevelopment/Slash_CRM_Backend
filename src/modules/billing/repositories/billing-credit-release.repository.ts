import { ConflictException } from '@nestjs/common';
import { AllocationEventType } from '../../../generated/prisma/enums';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { hash } from '../../commercial-documents/services/issued-documents.service';
import { D, fixed } from '../../quotations/utils/quotation-calculation.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { billingAudit } from '../services/billing-access.service';
import { istDateValue } from '../../payments/guards/financial-periods.guard';
import { computeReleaseTaxDelta, loadAdvanceUtilizationState } from '../../payments/repositories/payment-advance-gst.repository';

/**
 * Acquires payment_mutex and posts LIFO RELEASE / ADVANCE_UNAPPLY events back onto payment_records.unallocatedAmount
 * whenever issuing a Credit Note causes net allocations on the original invoice to exceed its effective balance.
 */
export async function releaseExcessAllocationsForCredit(
  tx: Tx,
  actor: Actor,
  creditRow: { id: string; originalId: string | null; number?: string | null },
  creditDocTotal: ReturnType<typeof D>,
) {
  if (!creditRow.originalId) return;
  const mutexRows = await tx.$queryRaw<unknown[]>`SELECT id FROM payment_mutex WHERE id = 1 FOR UPDATE`;
  if (mutexRows.length !== 1) throw new ConflictException('Payment coordination is unavailable.');

  const original = await tx.billingInvoice.findUniqueOrThrow({
    where: { id: creditRow.originalId },
    select: { id: true, clientId: true, number: true, financial: true },
  });
  const originalTotal = D(string(record(original.financial).total));
  const issuedCredits = await tx.billingInvoice.findMany({
    where: { originalId: original.id, kind: 'CREDIT_NOTE', status: 'ISSUED', id: { not: creditRow.id } },
    select: { financial: true },
  });
  const totalCredits = issuedCredits.reduce(
    (sum, item) => sum.plus(D(string(record(item.financial).total) || '0')),
    creditDocTotal,
  );
  const netInvoiceCap = originalTotal.minus(totalCredits).gt(0) ? originalTotal.minus(totalCredits) : D();

  const events = await tx.paymentAllocation.findMany({
    where: { invoiceId: original.id },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true, paymentId: true, eventType: true, amount: true, effectiveDate: true },
  });
  if (!events.length) return;

  const isPositive = (t: AllocationEventType) => t === 'ALLOCATE' || t === 'ADVANCE_APPLY';
  const netByPayment = new Map<string, ReturnType<typeof D>>();
  for (const ev of events) {
    const cur = netByPayment.get(ev.paymentId) ?? D();
    netByPayment.set(ev.paymentId, isPositive(ev.eventType) ? cur.plus(ev.amount) : cur.minus(ev.amount));
  }
  let totalAllocated = D();
  for (const val of netByPayment.values()) totalAllocated = totalAllocated.plus(val);
  if (totalAllocated.lte(netInvoiceCap)) return;

  let excess = totalAllocated.minus(netInvoiceCap);
  const orderedPaymentIds = [...new Set(events.filter(e => isPositive(e.eventType)).map(e => e.paymentId))];

  for (const paymentId of orderedPaymentIds) {
    if (excess.lte(0)) break;
    const allocatedOnInvoice = netByPayment.get(paymentId) ?? D();
    if (allocatedOnInvoice.lte(0)) continue;

    const payment = await tx.paymentRecord.findUniqueOrThrow({ where: { id: paymentId } });
    if (payment.status !== 'CONFIRMED') continue;
    const availToRelease = D(payment.allocatedAmount).lt(allocatedOnInvoice) ? D(payment.allocatedAmount) : allocatedOnInvoice;
    if (availToRelease.lte(0)) continue;

    const releaseAmt = excess.lte(availToRelease) ? excess : availToRelease;
    const releaseType = payment.kind === 'ADVANCE_RECEIPT' ? AllocationEventType.ADVANCE_UNAPPLY : AllocationEventType.RELEASE;
    const opKey = hash(`cn-rel:${creditRow.id}:${paymentId}:${original.id}:${events.length}`);
    const reqHash = hash(JSON.stringify({ creditId: creditRow.id, paymentId, invoiceId: original.id, amount: fixed(releaseAmt) }));

    let gstAdj: ReturnType<typeof record> | undefined;
    if (payment.kind === 'ADVANCE_RECEIPT' && record(payment.gstAdvanceSnapshot).applicable === true) {
      const util = await loadAdvanceUtilizationState(tx, payment);
      const invNet = util.perInvoiceNet.get(original.id);
      const gstSnap = record(payment.gstAdvanceSnapshot);
      const comps = Array.isArray(gstSnap.components) ? gstSnap.components.map(c => record(c)) : [];
      if (invNet && invNet.gross.gt(0)) {
        const delta = computeReleaseTaxDelta(invNet.gross, invNet.totalTax, invNet.components, releaseAmt);
        gstAdj = {
          direction: 'RELEASE', releaseCause: 'CREDIT_NOTE', creditInvoiceId: creditRow.id,
          appliedInvoiceNumber: original.number, grossReleased: fixed(releaseAmt),
          taxableValueAdjusted: fixed(delta.releaseTaxable), taxAdjusted: fixed(delta.releaseTax),
          components: comps.map((c, idx) => ({ kind: string(c.kind), rate: string(c.rate), amount: fixed(delta.releaseComps[idx] ?? D()) })),
        };
      }
    }

    const creditDate = istDateValue();
    await tx.paymentAllocation.create({
      data: {
        operationKey: opKey,
        requestHash: reqHash,
        paymentId,
        invoiceId: original.id,
        clientId: original.clientId,
        eventType: releaseType,
        amount: fixed(releaseAmt),
        effectiveDate: creditDate,
        actorId: actor.sub,
        reason: `Automatic LIFO release upon Credit Note ${creditRow.number ?? creditRow.id}`,
        gstAdjustmentSnapshot: gstAdj ? (gstAdj as unknown as Parameters<typeof tx.paymentAllocation.create>[0]['data']['gstAdjustmentSnapshot']) : undefined,
        snapshotHash: reqHash,
      },
    });
    await tx.paymentRecord.update({
      where: { id: paymentId },
      data: {
        allocatedAmount: { decrement: fixed(releaseAmt) },
        unallocatedAmount: { increment: fixed(releaseAmt) },
        version: { increment: 1 },
      },
    });
    await billingAudit(tx, actor, 'PaymentRecord', paymentId, 'CREDIT_NOTE_EXCESS_RELEASE', {
      creditInvoiceId: creditRow.id,
      invoiceId: original.id,
      releasedAmount: fixed(releaseAmt),
    });
    excess = excess.minus(releaseAmt);
  }
}
