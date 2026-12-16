import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { RefundStatus } from '../../../generated/prisma/enums';
import { record } from '../../commercial-documents/utils/document-projection.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { checkVersion, choice, idText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { assertFinancialPeriodOpen, istDateStr, istDateValue } from '../guards/financial-periods.guard';
import { PaymentAccessService, paymentLock } from './payment-access.service';
import { assertFundsAvailable } from '../repositories/payment-cheque-hold.repository';
import { loadAdvanceUtilizationState, PaymentGstService } from './payment-gst.service';
import { paymentAudit, pp } from '../repositories/payment-audit.repository';
import { PaymentReceiptsService } from './payment-receipts.service';
import { D, digest, fixed, json, methodKindFromSettings, money, operationDigest, requireNonCashReference } from '../utils/payment-values.util';

@Injectable()
export class PaymentRefundsService {
  constructor(
    private readonly txs: QuotationTransactionsService,
    private readonly access: PaymentAccessService,
    private readonly gst: PaymentGstService,
    private readonly receipts: PaymentReceiptsService,
  ) {}

  initiate(actor: Actor, rawPaymentId: string, input: unknown) {
    const paymentId = idText(rawPaymentId);
    const body = object(input, ['idempotencyKey', 'amount', 'paymentMethodId', 'bankAccountId', 'effectiveDate', 'reason', 'transactionRef']);
    const operationKey = operationDigest(body.idempotencyKey, 'refund idempotency key');
    const amount = money(body.amount, 'refund amount');
    const effStr = body.effectiveDate ? istDateStr(String(body.effectiveDate)) : istDateStr();
    const effectiveDate = istDateValue(effStr);
    const reason = requiredText(body.reason, 'refund reason', 500);

    return this.txs.write(async tx => {
      await paymentLock(tx);
      const payment = await this.access.payment(tx, actor, paymentId, pp.refund);
      const reqDigest = digest({
        actor: actor.sub, paymentId, amount: fixed(amount), effectiveDate: effStr,
        paymentMethodId: body.paymentMethodId ?? null, bankAccountId: body.bankAccountId ?? null, reason,
      });
      const existing = await tx.paymentRefund.findUnique({ where: { operationKey } });
      if (existing) {
        if (existing.requestHash !== reqDigest) throw new ConflictException('Refund idempotency key was already used with different details.');
        return existing;
      }

      await assertFinancialPeriodOpen(tx, effectiveDate);
      assertFundsAvailable(payment);
      if (payment.status !== 'CONFIRMED') throw new ConflictException('Refunds apply only to confirmed payments.');

      const pendingSum = await this.pendingRefundTotal(tx, paymentId);
      const availableForRefund = D(payment.unallocatedAmount).minus(pendingSum);
      if (amount.gt(availableForRefund)) {
        throw new ConflictException(`Refund amount INR ${fixed(amount)} exceeds refundable unallocated balance INR ${fixed(availableForRefund)}. Release allocations first if needed.`);
      }

      const method = body.paymentMethodId
        ? await tx.paymentMethod.findUnique({ where: { id: idText(body.paymentMethodId) } })
        : await tx.paymentMethod.findUnique({ where: { id: payment.paymentMethodId } });
      if (!method || method.status !== 'ACTIVE') throw new ConflictException('Active refund method is required.');
      const methodKind = methodKindFromSettings(method.code, method.name);
      const bankAccountId = body.bankAccountId ? idText(body.bankAccountId) : payment.bankAccountId;
      if (bankAccountId) {
        const bank = await tx.organizationBankAccount.findUnique({ where: { id: bankAccountId } });
        if (!bank || bank.status !== 'ACTIVE') throw new ConflictException('Active organization bank account required for refund.');
      }

      const snapshot = json({ paymentId, clientId: payment.clientId, amount: fixed(amount), effectiveDate: effStr, methodKind, reason });
      const snapHash = digest(snapshot);
      const row = await tx.paymentRefund.create({
        data: {
          operationKey,
          requestHash: reqDigest,
          paymentId,
          clientId: payment.clientId,
          creatorId: actor.sub,
          amount: fixed(amount),
          effectiveDate,
          methodKind,
          bankAccountId: bankAccountId ?? null,
          transactionRef: body.transactionRef ? String(body.transactionRef).trim().slice(0, 120) : null,
          reason,
          snapshot,
          snapshotHash: snapHash,
          status: RefundStatus.PENDING_APPROVAL,
        },
      });
      await paymentAudit(tx, actor, 'PaymentRefund', row.id, 'INITIATE_REFUND', { paymentId, amount: fixed(amount), reason });
      return row;
    });
  }

  decision(actor: Actor, rawRefundId: string, action: string, input: unknown) {
    const id = idText(rawRefundId);
    const act = choice(action, ['approve', 'reject'] as const, 'refund approval action');
    const body = object(input ?? {}, ['version', 'reason']);
    return this.txs.write(async tx => {
      await paymentLock(tx);
      const refund = await this.accessRefund(tx, actor, id, pp.approve);
      if (refund.status !== RefundStatus.PENDING_APPROVAL) throw new ConflictException('Refund is not pending approval.');
      checkVersion(body.version, refund.version);
      if (act === 'approve' && refund.creatorId === actor.sub) {
        throw new ConflictException('Refund initiator cannot approve their own refund.');
      }
      const nextStatus = act === 'approve' ? RefundStatus.APPROVED : RefundStatus.REJECTED;
      const rejReason = act === 'reject' ? requiredText(body.reason, 'refund rejection reason', 400) : null;
      const updated = await tx.paymentRefund.update({
        where: { id },
        data: {
          status: nextStatus,
          approvedById: act === 'approve' ? actor.sub : null,
          approvedAt: act === 'approve' ? new Date() : null,
          approvedHash: act === 'approve' ? refund.snapshotHash : null,
          reason: rejReason ? `${refund.reason} [Rejected: ${rejReason}]`.slice(0, 500) : refund.reason,
          version: { increment: 1 },
        },
      });
      await paymentAudit(tx, actor, 'PaymentRefund', id, act.toUpperCase() + '_REFUND', { status: nextStatus, reason: rejReason });
      return updated;
    });
  }

  confirmDisbursement(actor: Actor, rawRefundId: string, input: unknown) {
    const id = idText(rawRefundId);
    const body = object(input, ['version', 'transactionRef', 'effectiveDate', 'bankAccountId']);
    return this.txs.write(async tx => {
      await paymentLock(tx);
      const refund = await this.accessRefund(tx, actor, id, pp.refund);
      if (refund.status !== RefundStatus.APPROVED || refund.approvedHash !== refund.snapshotHash) {
        throw new ConflictException('Only approved unmodified refunds can be confirmed as disbursed.');
      }
      checkVersion(body.version, refund.version);

      const postDay = body.effectiveDate ? istDateValue(String(body.effectiveDate)) : (refund.effectiveDate ?? istDateValue());
      await assertFinancialPeriodOpen(tx, postDay);
      if (refund.methodKind !== 'CASH') {
        requireNonCashReference(refund.methodKind, body.transactionRef ?? refund.transactionRef, 'refund disbursement reference');
      }
      const payment = await this.access.payment(tx, actor, refund.paymentId, pp.view);
      assertFundsAvailable(payment);
      if (payment.status !== 'CONFIRMED' || D(refund.amount).gt(payment.unallocatedAmount)) {
        throw new ConflictException('Refund amount exceeds current unallocated confirmed payment balance.');
      }

      const bankAccountId = body.bankAccountId ? idText(body.bankAccountId) : refund.bankAccountId;
      const now = new Date();
      const advSnap = record(payment.gstAdvanceSnapshot);
      const isTaxableAdv = payment.kind === 'ADVANCE_RECEIPT' && advSnap.applicable === true;
      const origVoucher = isTaxableAdv
        ? await tx.paymentReceipt.findFirst({ where: { paymentId: payment.id, kind: 'RECEIPT_VOUCHER' }, select: { number: true, issuedAt: true } })
        : null;
      if (isTaxableAdv && !origVoucher) {
        throw new ConflictException('Cannot disburse GST advance refund without an issued original CGST Receipt Voucher.');
      }
      const utilState = isTaxableAdv ? await loadAdvanceUtilizationState(tx, payment) : undefined;
      const refundGst = origVoucher ? this.gst.buildRefundVoucherGst(payment, D(refund.amount), origVoucher, utilState) : null;
      const skippedReason = isTaxableAdv && !refundGst
        ? 'No Refund Voucher issued under CGST Section 31(3)(e): advance was already invoiced or credited via Credit Note.'
        : null;

      const updatedRefund = await tx.paymentRefund.update({
        where: { id },
        data: {
          status: RefundStatus.DISBURSED,
          effectiveDate: postDay,
          bankAccountId: bankAccountId ?? null,
          transactionRef: body.transactionRef ? String(body.transactionRef).trim().slice(0, 120) : refund.transactionRef,
          confirmedById: actor.sub,
          confirmedAt: now,
          snapshot: json({ ...record(refund.snapshot), refundGst, refundVoucherSkippedReason: skippedReason, disbursedDate: istDateStr(postDay) }),
          version: { increment: 1 },
        },
      });
      await tx.paymentRecord.update({
        where: { id: payment.id },
        data: { unallocatedAmount: { decrement: fixed(refund.amount) }, refundedAmount: { increment: fixed(refund.amount) }, version: { increment: 1 } },
      });

      let voucher = null;
      if (refundGst) {
        voucher = await this.receipts.issueRefundVoucher(tx, actor, updatedRefund, payment, refundGst as Prisma.InputJsonObject);
      }
      await paymentAudit(tx, actor, 'PaymentRefund', id, 'DISBURSE_REFUND', { paymentId: payment.id, amount: fixed(refund.amount), voucherNumber: voucher?.number ?? null });
      return { refund: updatedRefund, refundVoucher: voucher };
    });
  }

  private async pendingRefundTotal(tx: Tx, paymentId: string) {
    const pending = await tx.paymentRefund.findMany({
      where: { paymentId, status: { in: [RefundStatus.DRAFT, RefundStatus.PENDING_APPROVAL, RefundStatus.APPROVED] } },
      select: { amount: true },
    });
    return pending.reduce((s, r) => s.plus(r.amount), D());
  }

  private async accessRefund(tx: Tx, actor: Actor, id: string, permission: string) {
    const filter = await this.access.paymentFilter(tx, actor, permission);
    const row = await tx.paymentRefund.findFirst({ where: { id, payment: filter } });
    if (!row) throw new NotFoundException('Payment refund record not found.');
    return row;
  }
}
