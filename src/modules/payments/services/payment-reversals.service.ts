import { ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { AllocationEventType, DisputeStatus, PaymentStatus, ReversalKind, ReversalStatus } from '../../../generated/prisma/enums';
import { billingLock } from '../../billing/services/billing-access.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { checkVersion, choice, idText, nullableText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { assertFinancialPeriodOpen, istDateStr, istDateValue } from '../guards/financial-periods.guard';
import { PaymentAccessService, paymentLock } from './payment-access.service';
import { assertFundsAvailable, hasChequeHold } from '../repositories/payment-cheque-hold.repository';
import { loadAdvanceUtilizationState, PaymentGstService } from './payment-gst.service';
import { paymentAudit, pp } from '../repositories/payment-audit.repository';
import { D, digest, fixed, money, operationDigest } from '../utils/payment-values.util';

const revKinds = [ReversalKind.REVERSAL, ReversalKind.CHEQUE_BOUNCE] as const;

@Injectable()
export class PaymentReversalsService {
  constructor(
    private readonly txs: QuotationTransactionsService,
    private readonly access: PaymentAccessService,
    @Optional() private readonly gst?: PaymentGstService,
  ) {}

  initiate(actor: Actor, rawPaymentId: string, input: unknown) {
    const paymentId = idText(rawPaymentId);
    const body = object(input, ['idempotencyKey', 'kind', 'effectiveDate', 'reason']);
    const operationKey = operationDigest(body.idempotencyKey, 'reversal idempotency key');
    const kind = choice(body.kind ?? ReversalKind.REVERSAL, revKinds, 'reversal kind');
    if (kind === ReversalKind.CHEQUE_BOUNCE) throw new ConflictException('Use the cheque bounce action to record bank evidence.');
    const effStr = body.effectiveDate ? istDateStr(String(body.effectiveDate)) : istDateStr();
    const effectiveDate = istDateValue(effStr);
    const reason = requiredText(body.reason, 'reversal reason', 500);
    const reqHash = digest({ actor: actor.sub, paymentId, kind, effectiveDate: effStr, reason });

    return this.txs.write(async tx => {
      await paymentLock(tx);
      const payment = await this.access.payment(tx, actor, paymentId, pp.reverse);
      const existing = await tx.paymentReversal.findUnique({ where: { operationKey } });
      if (existing) {
        if (existing.requestHash !== reqHash) throw new ConflictException('Reversal idempotency key was used with different details.');
        return existing;
      }

      await assertFinancialPeriodOpen(tx, effectiveDate);
      const minStr = payment.methodKind === 'CHEQUE' && payment.clearedAt && istDateStr(payment.clearedAt) > istDateStr(payment.effectiveDate)
        ? istDateStr(payment.clearedAt) : istDateStr(payment.effectiveDate);
      if (effStr < minStr) {
        throw new ConflictException(`Reversal date ${effStr} cannot precede payment confirmation/clearance date ${minStr}.`);
      }
      if (payment.status !== PaymentStatus.CONFIRMED) {
        throw new ConflictException('Reversals require an active confirmed payment.');
      }
      assertFundsAvailable(payment);
      const reversible = D(payment.amount).minus(payment.refundedAmount);
      if (reversible.lte(0)) throw new ConflictException('Payment balance has already been fully refunded.');

      const openRev = await tx.paymentReversal.findFirst({
        where: { paymentId, status: { in: [ReversalStatus.PENDING_APPROVAL, ReversalStatus.APPROVED] } },
      });
      if (openRev) throw new ConflictException('A reversal is already pending for this payment.');

      const row = await tx.paymentReversal.create({
        data: {
          operationKey,
          requestHash: reqHash,
          paymentId,
          kind,
          creatorId: actor.sub,
          effectiveDate,
          reason,
          snapshotHash: reqHash,
          status: ReversalStatus.PENDING_APPROVAL,
        },
      });
      await paymentAudit(tx, actor, 'PaymentReversal', row.id, 'INITIATE_REVERSAL', { paymentId, amount: fixed(reversible), kind });
      return row;
    });
  }

  decision(actor: Actor, rawRevId: string, action: string, input: unknown) {
    const id = idText(rawRevId);
    const act = choice(action, ['approve', 'reject'] as const, 'reversal approval action');
    const body = object(input ?? {}, ['version', 'reason']);
    return this.txs.write(async tx => {
      await paymentLock(tx);
      const rev = await this.accessReversal(tx, actor, id, pp.approve);
      if (rev.status !== ReversalStatus.PENDING_APPROVAL) throw new ConflictException('Reversal is not pending approval.');
      checkVersion(body.version, rev.version);
      if (act === 'approve' && rev.creatorId === actor.sub) {
        throw new ConflictException('Reversal initiator cannot approve their own reversal.');
      }
      const nextStatus = act === 'approve' ? ReversalStatus.APPROVED : ReversalStatus.REJECTED;
      const rejectionReason = act === 'reject' ? requiredText(body.reason, 'rejection reason', 250) : null;
      const updated = await tx.paymentReversal.update({
        where: { id },
        data: {
          status: nextStatus,
          approvedById: act === 'approve' ? actor.sub : null,
          approvedAt: act === 'approve' ? new Date() : null,
          version: { increment: 1 },
        },
      });
      await paymentAudit(tx, actor, 'PaymentReversal', id, act.toUpperCase() + '_REVERSAL', { status: nextStatus, rejectionReason });
      return updated;
    });
  }

  confirm(actor: Actor, rawRevId: string, input: unknown) {
    const id = idText(rawRevId);
    const body = object(input ?? {}, ['version', 'effectiveDate']);
    return this.txs.write(async tx => {
      await billingLock(tx);
      await paymentLock(tx);
      const rev = await this.accessReversal(tx, actor, id, pp.reverse);
      const postDay = body.effectiveDate ? istDateValue(String(body.effectiveDate)) : (rev.effectiveDate ?? istDateValue());
      if (rev.status === ReversalStatus.CONFIRMED && rev.confirmedById === actor.sub &&
          Number(body.version) === rev.version - 1 && postDay.getTime() === rev.effectiveDate?.getTime()) return rev;
      if (rev.status !== ReversalStatus.APPROVED || !rev.approvedById || rev.approvedById === rev.creatorId) {
        throw new ConflictException('Only independently approved reversals can be confirmed.');
      }
      checkVersion(body.version, rev.version);
      if (rev.effectiveDate && postDay < rev.effectiveDate) throw new ConflictException('Posting cannot precede the recorded reversal date.');
      await assertFinancialPeriodOpen(tx, postDay);

      const payment = await this.access.payment(tx, actor, rev.paymentId, pp.view);
      if (payment.status !== PaymentStatus.CONFIRMED) throw new ConflictException('Payment is no longer in confirmed state.');
      if (rev.kind === ReversalKind.CHEQUE_BOUNCE) {
        if (payment.methodKind !== 'CHEQUE' || !hasChequeHold(payment)) throw new ConflictException('A recorded cheque bounce is required.');
      } else {
        assertFundsAvailable(payment);
      }
      const minStr = payment.methodKind === 'CHEQUE' && payment.clearedAt && istDateStr(payment.clearedAt) > istDateStr(payment.effectiveDate)
        ? istDateStr(payment.clearedAt) : istDateStr(payment.effectiveDate);
      if (istDateStr(postDay) < minStr) {
        throw new ConflictException(`Reversal effective date ${istDateStr(postDay)} cannot precede collection date ${minStr}.`);
      }
      if (payment.refunds.some(refund => refund.status === 'DISBURSED' &&
        istDateStr(refund.effectiveDate ?? refund.confirmedAt ?? postDay) > istDateStr(postDay))) {
        throw new ConflictException('Reversal cannot precede a disbursed refund.');
      }
      const revAmount = D(payment.amount).minus(payment.refundedAmount);

      const events = await tx.paymentAllocation.findMany({ where: { paymentId: payment.id }, select: { invoiceId: true, eventType: true, amount: true, effectiveDate: true } });
      const perInvoice = new Map<string, ReturnType<typeof D>>();
      for (const e of events) {
        if (e.effectiveDate > postDay) throw new ConflictException('Reversal cannot precede an existing allocation event.');
        const cur = perInvoice.get(e.invoiceId) ?? D();
        perInvoice.set(e.invoiceId, (e.eventType === 'ALLOCATE' || e.eventType === 'ADVANCE_APPLY') ? cur.plus(e.amount) : cur.minus(e.amount));
      }
      const utilState = payment.kind === 'ADVANCE_RECEIPT' && this.gst ? await loadAdvanceUtilizationState(tx, payment) : undefined;
      const relType = payment.kind === 'ADVANCE_RECEIPT' ? AllocationEventType.ADVANCE_UNAPPLY : AllocationEventType.RELEASE;
      const releasedInvoices: string[] = [];
      for (const [invoiceId, net] of perInvoice.entries()) {
        if (net.gt(0)) {
          const opKey = operationDigest(`rev-${rev.id}-${invoiceId}`);
          const snapHash = digest({ reversalId: rev.id, invoiceId, amount: fixed(net) });
          const gstAdj = utilState && this.gst
            ? this.gst.buildAllocationRelease(payment, { id: invoiceId, number: null }, net, utilState, 'REVERSAL_OR_BOUNCE')
            : null;
          await tx.paymentAllocation.create({
            data: {
              operationKey: opKey, requestHash: snapHash, paymentId: payment.id, invoiceId, clientId: payment.clientId,
              eventType: relType, amount: fixed(net), effectiveDate: postDay, actorId: actor.sub,
              relatedReversalId: rev.id, reason: `Released on payment reversal: ${rev.reason}`.slice(0, 500),
              gstAdjustmentSnapshot: gstAdj ?? undefined, snapshotHash: snapHash,
            },
          });
          releasedInvoices.push(invoiceId);
        }
      }

      const cancelledRefundIds = rev.kind === ReversalKind.CHEQUE_BOUNCE
        ? payment.refunds.filter(refund => ['DRAFT', 'PENDING_APPROVAL', 'APPROVED'].includes(refund.status)).map(refund => refund.id)
        : [];
      if (cancelledRefundIds.length) {
        await tx.paymentRefund.updateMany({
          where: { id: { in: cancelledRefundIds } }, data: { status: 'REJECTED', version: { increment: 1 } },
        });
      }
      const nextPayStatus = rev.kind === ReversalKind.CHEQUE_BOUNCE ? PaymentStatus.BOUNCED : PaymentStatus.REVERSED;
      await tx.paymentRecord.update({
        where: { id: payment.id },
        data: { status: nextPayStatus, referenceUniqueKey: null, allocatedAmount: '0.00', unallocatedAmount: '0.00', reversedAmount: fixed(revAmount), version: { increment: 1 } },
      });
      const confirmed = await tx.paymentReversal.update({
        where: { id },
        data: { status: ReversalStatus.CONFIRMED, effectiveDate: postDay, confirmedById: actor.sub, confirmedAt: new Date(), version: { increment: 1 } },
      });
      await paymentAudit(tx, actor, 'PaymentReversal', id, 'CONFIRM_REVERSAL', { paymentId: payment.id, reversedAmount: fixed(revAmount), releasedInvoices, cancelledRefundIds });
      return confirmed;
    });
  }

  openDispute(actor: Actor, rawPaymentId: string, input: unknown) {
    const paymentId = idText(rawPaymentId);
    const body = object(input, ['amount', 'reason', 'reference', 'notes']);
    const amount = money(body.amount, 'disputed amount');
    const reason = requiredText(body.reason, 'dispute reason', 500);
    const reference = requiredText(body.reference, 'dispute case reference', 120);
    return this.txs.write(async tx => {
      await paymentLock(tx);
      const payment = await this.access.payment(tx, actor, paymentId, pp.reverse);
      if (payment.status !== PaymentStatus.CONFIRMED || amount.gt(payment.amount)) {
        throw new ConflictException('Disputes apply up to confirmed payment amount.');
      }
      const row = await tx.paymentDispute.create({
        data: {
          paymentId, clientId: payment.clientId, actorId: actor.sub, amount: fixed(amount),
          reason, reference, notes: nullableText(body.notes, 'dispute notes', 1500) ?? null, status: DisputeStatus.OPEN,
        },
      });
      await tx.paymentRecord.update({ where: { id: paymentId }, data: { disputedAmount: fixed(amount), version: { increment: 1 } } });
      await paymentAudit(tx, actor, 'PaymentDispute', row.id, 'OPEN_DISPUTE', { paymentId, reference, amount: fixed(amount) });
      return row;
    });
  }

  updateDispute(actor: Actor, rawDisputeId: string, input: unknown) {
    const id = idText(rawDisputeId);
    const body = object(input, ['status', 'notes']);
    const status = choice(body.status, [DisputeStatus.OPEN, DisputeStatus.WON, DisputeStatus.LOST] as const, 'dispute status');
    return this.txs.write(async tx => {
      await paymentLock(tx);
      const filter = await this.access.paymentFilter(tx, actor, pp.reverse);
      const row = await tx.paymentDispute.findFirst({ where: { id, payment: filter } });
      if (!row) throw new NotFoundException('Dispute record not found.');
      const resolvedAt = status === DisputeStatus.WON || status === DisputeStatus.LOST ? new Date() : null;
      const updated = await tx.paymentDispute.update({
        where: { id },
        data: { status, notes: nullableText(body.notes, 'dispute notes', 1500) ?? row.notes, resolvedAt, version: { increment: 1 } },
      });
      if (status === DisputeStatus.WON) {
        await tx.paymentRecord.update({ where: { id: row.paymentId }, data: { disputedAmount: '0.00', version: { increment: 1 } } });
      }
      await paymentAudit(tx, actor, 'PaymentDispute', id, 'UPDATE_DISPUTE', { status });
      return updated;
    });
  }

  private async accessReversal(tx: Tx, actor: Actor, id: string, permission: string) {
    const filter = await this.access.paymentFilter(tx, actor, permission);
    const row = await tx.paymentReversal.findFirst({ where: { id, payment: filter } });
    if (!row) throw new NotFoundException('Payment reversal record not found.');
    return row;
  }
}
