import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { AllocationEventType } from '../../../generated/prisma/enums';
import { billingLock } from '../../billing/services/billing-access.service';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { idText, nullableText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { assertFinancialPeriodOpen, istDateStr, istDateValue } from '../guards/financial-periods.guard';
import { PaymentAccessService, paymentLock } from './payment-access.service';
import { assertFundsAvailable } from '../repositories/payment-cheque-hold.repository';
import { loadAdvanceUtilizationState, PaymentGstService } from './payment-gst.service';
import { assertInvoiceAdvanceGst } from '../repositories/payment-invoice-gst.repository';
import { paymentAudit, pp } from '../repositories/payment-audit.repository';
import { D, digest, fixed, money, operationDigest } from '../utils/payment-values.util';

const payableInvoiceKinds = new Set(['INVOICE', 'BILL_OF_SUPPLY', 'DEBIT_NOTE']);
const isPositiveAlloc = (t: AllocationEventType) => t === 'ALLOCATE' || t === 'ADVANCE_APPLY';

export type InvoiceBalanceSummary = {
  invoiceId: string; total: string; credited: string; netBillable: string; paid: string;
  outstanding: string; paymentStatus: 'NOT_APPLICABLE' | 'UNPAID' | 'PARTIALLY_PAID' | 'PAID';
};

@Injectable()
export class PaymentAllocationsService {
  constructor(
    private readonly txs: QuotationTransactionsService,
    private readonly access: PaymentAccessService,
    private readonly gst: PaymentGstService,
  ) {}

  async balancesMap(tx: Tx, invoiceIds: string[]): Promise<Map<string, InvoiceBalanceSummary>> {
    const out = new Map<string, InvoiceBalanceSummary>();
    if (!invoiceIds.length) return out;
    const [invoices, credits, allocs] = await Promise.all([
      tx.billingInvoice.findMany({ where: { id: { in: invoiceIds } }, select: { id: true, kind: true, status: true, financial: true } }),
      tx.billingInvoice.findMany({ where: { originalId: { in: invoiceIds }, kind: 'CREDIT_NOTE', status: 'ISSUED' }, select: { originalId: true, financial: true } }),
      tx.paymentAllocation.findMany({ where: { invoiceId: { in: invoiceIds } }, select: { invoiceId: true, eventType: true, amount: true } }),
    ]);
    const creditSums = new Map<string, ReturnType<typeof D>>();
    for (const c of credits) if (c.originalId) creditSums.set(c.originalId, (creditSums.get(c.originalId) ?? D()).plus(D(string(record(c.financial).total) || '0')));
    const paidSums = new Map<string, ReturnType<typeof D>>();
    for (const a of allocs) {
      const cur = paidSums.get(a.invoiceId) ?? D();
      paidSums.set(a.invoiceId, isPositiveAlloc(a.eventType) ? cur.plus(a.amount) : cur.minus(a.amount));
    }
    for (const inv of invoices) {
      const total = D(string(record(inv.financial).total) || '0');
      const credited = creditSums.get(inv.id) ?? D();
      const net = total.minus(credited).gt(0) ? total.minus(credited) : D();
      const paidRaw = paidSums.get(inv.id) ?? D();
      const paid = paidRaw.gt(0) ? paidRaw : D();
      const outstanding = net.minus(paid).gt(0) ? net.minus(paid) : D();
      const isReceivable = inv.status === 'ISSUED' && payableInvoiceKinds.has(inv.kind);
      const paymentStatus: InvoiceBalanceSummary['paymentStatus'] = !isReceivable
        ? 'NOT_APPLICABLE' : outstanding.eq(0) && net.gte(0) ? 'PAID' : paid.gt(0) ? 'PARTIALLY_PAID' : 'UNPAID';
      out.set(inv.id, { invoiceId: inv.id, total: fixed(total), credited: fixed(credited), netBillable: fixed(net), paid: fixed(paid), outstanding: fixed(outstanding), paymentStatus });
    }
    return out;
  }

  allocate(actor: Actor, rawId: string, input: unknown) {
    const id = idText(rawId);
    const body = object(input, ['idempotencyKey', 'allocations', 'effectiveDate', 'reason']);
    const hasKey = body.idempotencyKey !== undefined && body.idempotencyKey !== null && String(body.idempotencyKey).trim() !== '';
    const opKey = hasKey ? operationDigest(body.idempotencyKey) : operationDigest(`alloc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
    const itemsRaw = Array.isArray(body.allocations) ? body.allocations : [];
    if (!itemsRaw.length || itemsRaw.length > 50) throw new ConflictException('Provide 1 to 50 invoice allocations.');
    const items = itemsRaw.map((entry: unknown) => {
      const r = object(entry, ['invoiceId', 'amount']);
      return { invoiceId: idText(r.invoiceId), amount: money(r.amount, 'allocation amount') };
    });
    if (new Set(items.map(i => i.invoiceId)).size !== items.length) throw new ConflictException('Combine duplicate invoices into one line.');
    const explicitDateStr = body.effectiveDate ? istDateStr(String(body.effectiveDate)) : null;
    const reason = nullableText(body.reason, 'allocation note', 500) ?? null;
    const reqHash = digest({ op: 'ALLOCATE', actor: actor.sub, paymentId: id, effectiveDate: explicitDateStr, reason, items: items.map(i => ({ invoiceId: i.invoiceId, amount: fixed(i.amount) })) });

    return this.txs.write(async tx => {
      await billingLock(tx);
      await paymentLock(tx);
      const payment = await this.access.payment(tx, actor, id, pp.allocate);
      if (hasKey) {
        const replay = await this.replayIdempotency(tx, opKey, reqHash);
        if (replay) return this.loadAllocReplay(tx, actor, replay);
      }
      assertFundsAvailable(payment);
      if (payment.status !== 'CONFIRMED') throw new ConflictException('Only confirmed payments can be allocated.');
      const payColStr = this.collectionDateStr(payment);
      if (explicitDateStr && explicitDateStr < payColStr) {
        throw new ConflictException(`Allocation effective date ${explicitDateStr} cannot precede payment collection date ${payColStr}.`);
      }
      const res = await this.applyAllocations(tx, actor, payment, items, explicitDateStr ? istDateValue(explicitDateStr) : null, opKey, reason);
      if (hasKey) await this.saveIdempotency(tx, actor, payment.id, opKey, reqHash, { allocatedTotal: res.allocatedTotal, ids: res.allocations.map(a => a.id) });
      return res;
    });
  }

  autoAllocateOldest(actor: Actor, rawId: string, input: unknown) {
    const id = idText(rawId);
    const body = object(input ?? {}, ['idempotencyKey', 'effectiveDate', 'maxAmount', 'reason']);
    const hasKey = body.idempotencyKey !== undefined && body.idempotencyKey !== null && String(body.idempotencyKey).trim() !== '';
    const opKey = hasKey ? operationDigest(body.idempotencyKey) : operationDigest(`auto-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
    const explicitDateStr = body.effectiveDate ? istDateStr(String(body.effectiveDate)) : null;
    const maxAmtInput = body.maxAmount ? fixed(money(body.maxAmount, 'maximum auto-allocation')) : null;
    const reason = nullableText(body.reason, 'allocation note', 500) ?? 'Opt-in oldest-due-first auto-allocation';
    const reqHash = digest({ op: 'AUTO_ALLOCATE', actor: actor.sub, paymentId: id, effectiveDate: explicitDateStr, maxAmount: maxAmtInput, reason });

    return this.txs.write(async tx => {
      await billingLock(tx);
      await paymentLock(tx);
      const payment = await this.access.payment(tx, actor, id, pp.allocate);
      if (hasKey) {
        const replay = await this.replayIdempotency(tx, opKey, reqHash);
        if (replay) return this.loadAllocReplay(tx, actor, replay);
      }
      assertFundsAvailable(payment);
      if (payment.status !== 'CONFIRMED') throw new ConflictException('Only confirmed payments can be auto-allocated.');
      const payColStr = this.collectionDateStr(payment);
      if (explicitDateStr && explicitDateStr < payColStr) {
        throw new ConflictException(`Auto-allocation date ${explicitDateStr} cannot precede payment collection date ${payColStr}.`);
      }
      const unallocatedFree = await this.freeUnallocated(tx, payment);
      const cap = maxAmtInput ? D(maxAmtInput) : unallocatedFree;
      const avail = unallocatedFree.lt(cap) ? unallocatedFree : cap;
      if (avail.lte(0)) throw new ConflictException('No unallocated balance remains (after pending refunds) on this payment.');
      const res = await this.allocateOldestInTx(tx, actor, payment, avail, explicitDateStr ? istDateValue(explicitDateStr) : null, opKey, reason);
      if (hasKey) await this.saveIdempotency(tx, actor, payment.id, opKey, reqHash, { allocatedTotal: res.allocatedTotal, ids: res.allocations.map(a => a.id) });
      return res;
    });
  }

  async allocateOldestInTx(
    tx: Tx, actor: Actor, payment: Prisma.PaymentRecordGetPayload<{}>,
    budget: ReturnType<typeof D>, explicitDate: Date | null, opKey: string, reason: string,
  ) {
    const invWhere = await this.access.invoiceWhere(tx, actor, pp.allocate);
    const candidates = await tx.billingInvoice.findMany({
      where: { clientId: payment.clientId, status: 'ISSUED', kind: { in: ['INVOICE', 'BILL_OF_SUPPLY', 'DEBIT_NOTE'] }, ...invWhere },
      orderBy: [{ issuedAt: 'asc' }, { id: 'asc' }],
      select: { id: true, kind: true, issuedAt: true, financial: true },
    });
    const isTaxableAdv = payment.kind === 'ADVANCE_RECEIPT' && record(payment.gstAdvanceSnapshot).applicable === true;
    const cutoffStr = explicitDate ? istDateStr(explicitDate) : null;
    const eligible = candidates.filter(c => {
      if (isTaxableAdv && c.kind === 'BILL_OF_SUPPLY') return false;
      if (cutoffStr && c.issuedAt && istDateStr(c.issuedAt) > cutoffStr) return false;
      return true;
    });
    if (!eligible.length) return { allocatedTotal: '0.00', allocations: [] };
    const balances = await this.balancesMap(tx, eligible.map(c => c.id));
    const ordered = eligible
      .map(c => ({
        id: c.id,
        dueOn: string(record(c.financial).dueOn) || (c.issuedAt ? istDateStr(c.issuedAt) : '9999-12-31'),
        issuedAt: c.issuedAt?.getTime() ?? 0,
        outstanding: D(balances.get(c.id)?.outstanding ?? '0'),
      }))
      .filter(c => c.outstanding.gt(0))
      .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.issuedAt - b.issuedAt || a.id.localeCompare(b.id));

    let left = budget;
    const plan: { invoiceId: string; amount: ReturnType<typeof D> }[] = [];
    for (const c of ordered) {
      if (left.lte(0)) break;
      const take = left.lte(c.outstanding) ? left : c.outstanding;
      plan.push({ invoiceId: c.id, amount: take });
      left = left.minus(take);
    }
    if (!plan.length) return { allocatedTotal: '0.00', allocations: [] };
    return this.applyAllocations(tx, actor, payment, plan, explicitDate, opKey, reason);
  }

  private async applyAllocations(
    tx: Tx, actor: Actor, payment: Prisma.PaymentRecordGetPayload<{}>,
    items: { invoiceId: string; amount: ReturnType<typeof D> }[], explicitDate: Date | null, baseOpKey: string, reason: string | null,
  ) {
    const totalReq = items.reduce((s, i) => s.plus(i.amount), D());
    const freeAvail = await this.freeUnallocated(tx, payment);
    if (totalReq.gt(freeAvail)) {
      throw new ConflictException(`Requested allocation INR ${fixed(totalReq)} exceeds available balance INR ${fixed(freeAvail)}.`);
    }
    const invoices = await Promise.all(items.map(i => this.access.invoiceInScope(tx, actor, i.invoiceId, pp.allocate)));
    const balances = await this.balancesMap(tx, items.map(i => i.invoiceId));
    const voucher = await tx.paymentReceipt.findFirst({ where: { paymentId: payment.id, kind: 'RECEIPT_VOUCHER' }, select: { number: true, issuedAt: true } });
    const isTaxableAdv = payment.kind === 'ADVANCE_RECEIPT' && record(payment.gstAdvanceSnapshot).applicable === true;
    if (isTaxableAdv && !voucher) throw new ConflictException('An original GST Receipt Voucher is required before applying the advance.');
    const utilState = isTaxableAdv ? await loadAdvanceUtilizationState(tx, payment) : undefined;

    let maxStr = this.collectionDateStr(payment);
    for (const inv of invoices) {
      if (inv.clientId !== payment.clientId) throw new NotFoundException('Target invoice not found for this Client.');
      if (inv.status !== 'ISSUED' || !payableInvoiceKinds.has(inv.kind)) throw new ConflictException(`Document ${inv.number ?? inv.id} cannot receive invoice allocations.`);
      if (isTaxableAdv && inv.kind === 'BILL_OF_SUPPLY') throw new ConflictException('Taxable GST advance receipts can only adjust against Tax Invoices or Debit Notes.');
      const invStr = inv.issuedAt ? istDateStr(inv.issuedAt) : maxStr;
      if (explicitDate && istDateStr(explicitDate) < invStr) throw new ConflictException(`Allocation date ${istDateStr(explicitDate)} cannot precede document ${inv.number ?? inv.id} issue date ${invStr}.`);
      if (invStr > maxStr) maxStr = invStr;
    }
    const postDate = explicitDate ?? istDateValue(maxStr);
    await assertFinancialPeriodOpen(tx, postDate);

    const eventType = payment.kind === 'ADVANCE_RECEIPT' ? AllocationEventType.ADVANCE_APPLY : AllocationEventType.ALLOCATE;
    const created = [];
    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx], inv = invoices[idx], bal = balances.get(inv.id);
      if (!bal || item.amount.gt(bal.outstanding)) throw new ConflictException(`Allocation to ${inv.number ?? inv.id} exceeds outstanding INR ${bal?.outstanding ?? '0.00'}.`);
      const gstAdj = this.gst.buildAllocationAdjustment(payment, inv, item.amount, voucher, utilState);
      if (gstAdj) await assertInvoiceAdvanceGst(tx, inv, gstAdj);
      const lineKey = digest({ baseOpKey, idx });
      const snapHash = digest({ paymentId: payment.id, invoiceId: inv.id, amount: fixed(item.amount), gstAdj });
      created.push(await tx.paymentAllocation.create({
        data: { operationKey: lineKey, requestHash: snapHash, paymentId: payment.id, invoiceId: inv.id, clientId: payment.clientId, eventType, amount: fixed(item.amount), effectiveDate: postDate, actorId: actor.sub, reason, gstAdjustmentSnapshot: gstAdj ?? undefined, snapshotHash: snapHash },
      }));
    }
    await tx.paymentRecord.update({ where: { id: payment.id }, data: { allocatedAmount: { increment: fixed(totalReq) }, unallocatedAmount: { decrement: fixed(totalReq) }, version: { increment: 1 } } });
    await paymentAudit(tx, actor, 'PaymentRecord', payment.id, 'ALLOCATE', { allocatedTotal: fixed(totalReq), invoiceIds: items.map(i => i.invoiceId) });
    return { allocatedTotal: fixed(totalReq), allocations: created };
  }

  release(actor: Actor, rawId: string, input: unknown) {
    const id = idText(rawId);
    const body = object(input, ['idempotencyKey', 'invoiceId', 'amount', 'reason', 'effectiveDate']);
    const invoiceId = idText(body.invoiceId);
    const amount = money(body.amount, 'release amount');
    const reason = requiredText(body.reason, 'allocation release reason', 500);
    const hasKey = body.idempotencyKey !== undefined && body.idempotencyKey !== null && String(body.idempotencyKey).trim() !== '';
    const opKey = hasKey ? operationDigest(body.idempotencyKey) : operationDigest(`rel-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
    const explicitDateStr = body.effectiveDate ? istDateStr(String(body.effectiveDate)) : null;
    const reqHash = digest({ op: 'RELEASE', actor: actor.sub, paymentId: id, invoiceId, amount: fixed(amount), reason, effectiveDate: explicitDateStr });

    return this.txs.write(async tx => {
      await billingLock(tx);
      await paymentLock(tx);
      const payment = await this.access.payment(tx, actor, id, pp.allocate);
      const inv = await this.access.invoiceInScope(tx, actor, invoiceId, pp.allocate);
      if (hasKey) {
        const replay = await this.replayIdempotency(tx, opKey, reqHash);
        if (replay) return tx.paymentAllocation.findUniqueOrThrow({ where: { id: string(replay.allocationId) } });
      }
      assertFundsAvailable(payment);
      if (payment.status !== 'CONFIRMED') throw new ConflictException('Only confirmed payment allocations can be released.');
      const events = await tx.paymentAllocation.findMany({ where: { paymentId: id, invoiceId }, select: { eventType: true, amount: true, effectiveDate: true } });
      const netOnInvoice = events.reduce((s, e) => isPositiveAlloc(e.eventType) ? s.plus(e.amount) : s.minus(e.amount), D());
      if (amount.gt(netOnInvoice) || amount.gt(payment.allocatedAmount)) throw new ConflictException(`Cannot release INR ${fixed(amount)}; net allocated on invoice is INR ${fixed(netOnInvoice)}.`);

      let minStr = this.collectionDateStr(payment);
      for (const e of events) { const ds = istDateStr(e.effectiveDate); if (ds > minStr) minStr = ds; }
      if (explicitDateStr && explicitDateStr < minStr) throw new ConflictException(`Release date ${explicitDateStr} cannot precede latest allocation date ${minStr}.`);
      const postDate = explicitDateStr ? istDateValue(explicitDateStr) : istDateValue(minStr);
      await assertFinancialPeriodOpen(tx, postDate);

      const utilState = payment.kind === 'ADVANCE_RECEIPT' && record(payment.gstAdvanceSnapshot).applicable === true ? await loadAdvanceUtilizationState(tx, payment) : undefined;
      const gstAdj = this.gst.buildAllocationRelease(payment, inv, amount, utilState, 'MANUAL_RELEASE');
      const eventType = payment.kind === 'ADVANCE_RECEIPT' ? AllocationEventType.ADVANCE_UNAPPLY : AllocationEventType.RELEASE;
      const snapHash = digest({ paymentId: id, invoiceId, amount: fixed(amount), reason, gstAdj });
      const row = await tx.paymentAllocation.create({
        data: { operationKey: opKey, requestHash: snapHash, paymentId: id, invoiceId, clientId: payment.clientId, eventType, amount: fixed(amount), effectiveDate: postDate, actorId: actor.sub, reason, gstAdjustmentSnapshot: gstAdj ?? undefined, snapshotHash: snapHash },
      });
      await tx.paymentRecord.update({ where: { id }, data: { allocatedAmount: { decrement: fixed(amount) }, unallocatedAmount: { increment: fixed(amount) }, version: { increment: 1 } } });
      await paymentAudit(tx, actor, 'PaymentRecord', id, 'RELEASE_ALLOCATION', { invoiceId, releasedAmount: fixed(amount), reason });
      if (hasKey) await this.saveIdempotency(tx, actor, payment.id, opKey, reqHash, { allocationId: row.id });
      return row;
    });
  }

  private collectionDateStr(payment: { methodKind: string; effectiveDate: Date; clearedAt: Date | null }) {
    const eff = istDateStr(payment.effectiveDate), clr = payment.clearedAt ? istDateStr(payment.clearedAt) : null;
    return payment.methodKind === 'CHEQUE' && clr && clr > eff ? clr : eff;
  }

  private async freeUnallocated(tx: Tx, payment: { id: string; unallocatedAmount: Prisma.Decimal }) {
    const pending = await tx.paymentRefund.findMany({ where: { paymentId: payment.id, status: { in: ['DRAFT', 'PENDING_APPROVAL', 'APPROVED'] } }, select: { amount: true } });
    const pendSum = pending.reduce((s, r) => s.plus(r.amount), D());
    return D(payment.unallocatedAmount).minus(pendSum);
  }

  private async replayIdempotency(tx: Tx, opKey: string, reqHash: string) {
    const log = await tx.auditLog.findFirst({ where: { module: 'payments', entityType: 'AllocIdempotency', requestId: opKey } });
    if (!log) return null;
    const saved = record(log.newValues);
    if (string(saved.requestHash) !== reqHash) throw new ConflictException('This allocation idempotency key was already used with a different payload.');
    return saved;
  }

  private async loadAllocReplay(tx: Tx, actor: Actor, saved: Record<string, unknown>) {
    const ids = Array.isArray(saved.ids) ? saved.ids.map(String) : [];
    const allocations = ids.length ? await tx.paymentAllocation.findMany({ where: { id: { in: ids } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }) : [];
    await Promise.all([...new Set(allocations.map(event => event.invoiceId))].map(id => this.access.invoiceInScope(tx, actor, id, pp.allocate)));
    return { allocatedTotal: string(saved.allocatedTotal) || '0.00', allocations };
  }

  private saveIdempotency(tx: Tx, actor: Actor, paymentId: string, opKey: string, reqHash: string, extra: Record<string, unknown>) {
    return tx.auditLog.create({ data: { module: 'payments', actorUserId: actor.sub, entityType: 'AllocIdempotency', entityId: paymentId.slice(0, 30), requestId: opKey, action: 'CREATE', newValues: { requestHash: reqHash, ...extra } as Prisma.InputJsonObject } });
  }
}
