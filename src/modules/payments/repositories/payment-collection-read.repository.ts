import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { list, record, string } from '../../commercial-documents/utils/document-projection.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { istDateStr, istDateValue } from '../guards/financial-periods.guard';
import type { PaymentAccessService } from '../services/payment-access.service';
import { chequeHoldsAsOf } from './payment-cheque-hold.repository';
import { buildPaymentSlices, paymentCollectionDateStr, sliceMatchesFilters, type ReportFilters } from '../utils/payment-report-attribution.util';
import { collectionPeriod, collectionStatuses, settlementPeriod } from './payment-report-period.repository';
import type { reportGroupings, UnappliedCollection } from '../services/payment-reports.service';
import { D, fixed } from '../utils/payment-values.util';

type Input = { tx: Tx; access: PaymentAccessService; actor: Actor; permission: string; filters: ReportFilters;
  from?: string; to?: string; groupBy: typeof reportGroupings[number]; maximum?: number;
  selectedStatus?: typeof collectionStatuses[number]; onUnapplied?: (row: UnappliedCollection) => void };
type Decimal = ReturnType<typeof D>;
type Bucket = { label: string; count: number; gross: Decimal; taxableValue: Decimal; tax: Decimal;
  adjustedTax: Decimal; refundedTax: Decimal; remainingTax: Decimal };
type Add = (key: string, label: string, pId: string, amt: Decimal, taxVal?: Decimal, tax?: Decimal,
  adjT?: Decimal, refT?: Decimal, remT?: Decimal) => void;

const batchSize = 500;
const check = (count: number, limit?: number) => {
  if (limit !== undefined && count > limit) throw new BadRequestException('Narrow the collection report filters.');
};

async function* pages<T extends { id: string }>(read: (cursor: { id: string } | undefined) => Promise<T[]>) {
  let cursor: { id: string } | undefined;
  for (;;) {
    const page = await read(cursor);
    if (page.length) yield page;
    if (page.length < batchSize) return;
    cursor = { id: page[page.length - 1].id };
  }
}

const position = (cursor?: { id: string }) => ({ take: batchSize, ...(cursor ? { cursor, skip: 1 } : {}) });

export async function readPaymentCollections(c: Input) {
  const { tx, actor, access, permission, filters, from, to, groupBy, maximum, selectedStatus } = c;
  const hasEntity = Boolean(filters.dealId || filters.agreementId || filters.projectId || filters.courseId || filters.internshipId);
  const [scope, invoices, agreements] = await Promise.all([
    access.paymentFilter(tx, actor, permission), access.invoiceLookupWhere(tx, actor, permission), access.agreementLookupWhere(tx, actor, permission),
  ]);
  const buckets = new Map<string, Bucket>();
  const addForPage = (): Add => {
    const seen = new Map<string, Set<string>>();
    return (key, label, pId, amt, taxVal = D(), tax = D(), adjT = D(), refT = D(), remT = D()) => {
      const row = buckets.get(key) ?? { label, count: 0, gross: D(), taxableValue: D(), tax: D(),
        adjustedTax: D(), refundedTax: D(), remainingTax: D() };
      const ids = seen.get(key) ?? new Set();
      if (!ids.has(pId)) { ids.add(pId); row.count++; }
      seen.set(key, ids);
      row.gross = row.gross.plus(amt);
      row.taxableValue = row.taxableValue.plus(taxVal);
      row.tax = row.tax.plus(tax);
      row.adjustedTax = row.adjustedTax.plus(adjT);
      row.refundedTax = row.refundedTax.plus(refT);
      row.remainingTax = row.remainingTax.plus(remT);
      buckets.set(key, row);
    };
  };

  const cohort: Prisma.PaymentRecordWhereInput = { AND: [scope, {
    clientId: filters.clientId, methodKind: filters.methodKind, bankAccountId: filters.bankAccountId,
    status: selectedStatus ?? { in: [...collectionStatuses] }, confirmedAt: { not: null }, isSimulated: false,
  }, collectionPeriod(from, to)] };
  const cutoff = to ?? istDateStr();
  const settlement = settlementPeriod(from, to);
  const beforeCutoff = settlementPeriod(undefined, cutoff);
  const matched = new Set<string>();
  let gross = D(), unallocated = D(), exposure = D(), refunded = D(), reversed = D();
  let confirmations = 0, scanned = 0, priorRefundCount = 0;
  for await (const confirmed of pages(cursor => tx.paymentRecord.findMany({ ...position(cursor), where: cohort,
    orderBy: [{ effectiveDate: 'asc' }, { id: 'asc' }], include: {
      client: { select: { id: true, displayName: true } }, bankAccount: { select: { id: true, bank: true, accountLastFour: true } },
    },
  }))) {
    scanned += confirmed.length;
    check(scanned, maximum);
    const paymentId = { in: confirmed.map(row => row.id) };
    const [slices, priorRefunds, priorReversals] = await Promise.all([
      buildPaymentSlices(tx, confirmed, to, { invoices, agreements }),
      tx.paymentRefund.findMany({ where: { paymentId, status: 'DISBURSED', ...beforeCutoff },
        select: { paymentId: true, amount: true, snapshot: true } }),
      tx.paymentReversal.findMany({ where: { paymentId, status: 'CONFIRMED', ...beforeCutoff },
        distinct: ['paymentId'], select: { paymentId: true } }),
    ]);
    priorRefundCount += priorRefunds.length;
    check(priorRefundCount, maximum);
    const reversedBefore = new Set(priorReversals.map(row => row.paymentId));
    const selected = hasEntity ? slices.filter(slice => sliceMatchesFilters(slice, filters)) : slices;
    const ids = new Set(selected.map(slice => slice.paymentId));
    if (hasEntity) for (const id of ids) matched.add(id);
    confirmations += hasEntity ? ids.size : confirmed.length;
    for (const slice of selected) gross = gross.plus(slice.gross);

    const add = addForPage();
    if (groupBy === 'GST_ADVANCES') {
      const advances = confirmed.filter(row => ids.has(row.id) && row.kind === 'ADVANCE_RECEIPT' &&
        record(row.gstAdvanceSnapshot).applicable === true);
      await gstBreakdown(tx, advances, priorRefunds, to, add);
    } else if (groupBy === 'DEAL' || groupBy === 'AGREEMENT' || groupBy === 'PROJECT' || groupBy === 'COURSE' || groupBy === 'INTERNSHIP') {
      for (const slice of selected) {
        const [key, label] = slice.isUnallocated ? ['UNALLOCATED', 'Unallocated Collections / Advances']
          : groupBy === 'DEAL' ? [slice.dealId ?? 'UNATTRIBUTED', slice.dealLabel ?? 'Not Linked to Deal']
          : groupBy === 'AGREEMENT' ? [slice.agreementId ?? 'UNATTRIBUTED', slice.agreementLabel ?? 'Not Linked to Agreement']
          : groupBy === 'PROJECT' ? [slice.projectId ?? 'UNATTRIBUTED', slice.projectLabel ?? 'Not Linked to Project']
          : groupBy === 'COURSE' ? [slice.courseId ?? 'UNATTRIBUTED', slice.courseLabel ?? 'Not Linked to Course']
          : [slice.internshipId ?? 'UNATTRIBUTED', slice.internshipLabel ?? 'Not Linked to Internship'];
        add(key, label, slice.paymentId, slice.gross);
      }
    } else if (groupBy !== 'REFUNDS') {
      const attributed = new Map<string, Decimal>();
      for (const row of selected) attributed.set(row.paymentId, (attributed.get(row.paymentId) ?? D()).plus(row.gross));
      for (const payment of confirmed) {
        const amount = hasEntity ? attributed.get(payment.id) ?? D() : D(payment.amount);
        if (amount.lte(0)) continue;
        const day = paymentCollectionDateStr(payment);
        const gst = record(payment.gstAdvanceSnapshot);
        const taxable = payment.kind === 'ADVANCE_RECEIPT' && gst.applicable === true;
        const key = groupBy === 'DAILY' ? day : groupBy === 'MONTHLY' ? day.slice(0, 7) : groupBy === 'YEARLY' ? day.slice(0, 4)
          : groupBy === 'METHOD' ? payment.methodKind : groupBy === 'BANK_ACCOUNT' ? payment.bankAccount?.id ?? 'UNASSIGNED' : payment.clientId;
        const label = groupBy === 'CLIENT' ? payment.client.displayName
          : groupBy === 'BANK_ACCOUNT' ? payment.bankAccount
            ? payment.bankAccount.bank + ' (****' + payment.bankAccount.accountLastFour + ')' : 'Cash / Unassigned' : key;
        add(key, label, payment.id, amount, taxable ? D(string(gst.taxableValue) || '0') : D(),
          taxable ? D(string(gst.totalTax) || '0') : D());
      }
    }

    const refundSums = new Map<string, Decimal>();
    for (const row of priorRefunds) refundSums.set(row.paymentId, (refundSums.get(row.paymentId) ?? D()).plus(row.amount));
    const held = await chequeHoldsAsOf(tx, confirmed.map(row => row.id), cutoff, reversedBefore);
    for (const payment of confirmed) if (held.has(payment.id) && (!hasEntity || ids.has(payment.id)))
      exposure = exposure.plus(payment.amount).minus(refundSums.get(payment.id) ?? D());
    const byId = c.onUnapplied ? new Map(confirmed.map(row => [row.id, row])) : undefined;
    for (const slice of selected) {
      if (!slice.isUnallocated || reversedBefore.has(slice.paymentId) || held.has(slice.paymentId)) continue;
      const amount = slice.gross.minus(refundSums.get(slice.paymentId) ?? D());
      if (amount.lte(0)) continue;
      unallocated = unallocated.plus(amount);
      const payment = byId?.get(slice.paymentId);
      if (payment) c.onUnapplied?.({ paymentId: payment.id, client: payment.client.displayName,
        currency: payment.currency, kind: payment.kind, amount: fixed(amount) });
    }
  }

  let events = 0;
  for await (const refunds of pages(cursor => tx.paymentRefund.findMany({ ...position(cursor), orderBy: { id: 'asc' },
    where: { payment: { AND: [scope, { status: selectedStatus }] }, clientId: filters.clientId,
      bankAccountId: filters.bankAccountId, status: 'DISBURSED', ...settlement },
    select: { id: true, paymentId: true, methodKind: true, amount: true },
  }))) {
    events += refunds.length;
    check(events, maximum);
    const add = addForPage();
    for (const row of refunds) {
      if (groupBy === 'REFUNDS') add(row.methodKind, row.methodKind + ' Refunds', row.id, D(row.amount));
      if (!hasEntity || matched.has(row.paymentId)) refunded = refunded.plus(row.amount);
    }
  }

  events = 0;
  for await (const reversals of pages(cursor => tx.paymentReversal.findMany({ ...position(cursor), orderBy: { id: 'asc' },
    where: { payment: { AND: [scope, { clientId: filters.clientId, isSimulated: false, confirmedAt: { not: null }, status: selectedStatus }] },
      status: 'CONFIRMED', ...settlement },
    select: { id: true, paymentId: true, payment: { select: { amount: true, refundedAmount: true } } },
  }))) {
    events += reversals.length;
    check(events, maximum);
    for (const row of reversals) if (!hasEntity || matched.has(row.paymentId))
      reversed = reversed.plus(D(row.payment.amount).minus(row.payment.refundedAmount));
  }

  const retained = gross.minus(refunded).minus(reversed);
  return {
    groupBy,
    summary: {
      confirmedCount: confirmations, grossCollected: fixed(gross), unallocatedAdvanceCredit: fixed(unallocated),
      pendingChequeReversalExposure: fixed(exposure), refundsDisbursed: fixed(refunded),
      reversedOrBounced: fixed(reversed), netCashRetained: fixed(retained.gt(0) ? retained : D()),
    },
    breakdown: [...buckets].map(([key, row]) => ({ key, label: row.label, count: row.count, gross: fixed(row.gross),
      taxableValue: fixed(row.taxableValue), tax: fixed(row.tax),
      ...(groupBy === 'GST_ADVANCES' ? { adjustedTax: fixed(row.adjustedTax), refundedTax: fixed(row.refundedTax),
        remainingTax: fixed(row.remainingTax) } : {}),
    })),
  };
}

async function gstBreakdown(tx: Tx, advances: { id: string; amount: Prisma.Decimal; gstAdvanceSnapshot: unknown }[],
  refunds: { paymentId: string; snapshot: unknown }[], to: string | undefined, add: Add) {
  if (!advances.length) return;
  const allocations = await tx.paymentAllocation.findMany({
    where: { paymentId: { in: advances.map(row => row.id) }, effectiveDate: to ? { lte: istDateValue(to) } : undefined },
    select: { paymentId: true, eventType: true, gstAdjustmentSnapshot: true },
  });
  const adjusted = new Map<string, Decimal>();
  const returned = new Map<string, Decimal>();
  for (const row of allocations) {
    const tax = D(string(record(row.gstAdjustmentSnapshot).taxAdjusted) || '0');
    const total = adjusted.get(row.paymentId) ?? D();
    adjusted.set(row.paymentId, row.eventType === 'ADVANCE_APPLY' ? total.plus(tax) : total.minus(tax));
  }
  for (const row of refunds) {
    const tax = D(string(record(record(row.snapshot).refundGst).totalTax) || '0');
    returned.set(row.paymentId, (returned.get(row.paymentId) ?? D()).plus(tax));
  }
  for (const row of advances) {
    const gst = record(row.gstAdvanceSnapshot);
    const key = list(gst.components).map(part => string(record(part).kind)).join('+') || 'IGST';
    const original = D(string(gst.totalTax) || '0'), adjustedTax = adjusted.get(row.id) ?? D(), refunded = returned.get(row.id) ?? D();
    const balance = original.minus(adjustedTax).minus(refunded);
    add(key, key + ' Advance Vouchers', row.id, D(row.amount), D(string(gst.taxableValue) || '0'),
      original, adjustedTax, refunded, balance.gt(0) ? balance : D());
  }
}
