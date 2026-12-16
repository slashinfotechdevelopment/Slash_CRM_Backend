import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { PaymentStatus } from '../../../generated/prisma/enums';
import { billingLock } from '../../billing/services/billing-access.service';
import { CommercialMediaService, type Upload } from '../../commercial-documents/services/commercial-media.service';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { choice, idText, object, optionalBool, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { assertFinancialPeriodOpen, istDateStr, istDateValue } from '../guards/financial-periods.guard';
import { PaymentAccessService, paymentLock } from './payment-access.service';
import { PaymentAllocationsService } from './payment-allocations.service';
import { latestApprovalRound, paymentApprovalRequirements, requireCurrentApprovalRound } from '../repositories/payment-approval-round.repository';
import { recordConfirmedChequeBounce } from '../repositories/payment-cheque-hold.repository';
import { pp, paymentAudit } from '../repositories/payment-audit.repository';
import { parsePolicyConfig } from './payment-policy.service';
import { PaymentReceiptsService } from './payment-receipts.service';
import { D, digest, fixed, operationDigest, requireNonCashReference } from '../utils/payment-values.util';

@Injectable()
export class PaymentLifecycleService {
  constructor(
    private readonly txs: QuotationTransactionsService,
    private readonly access: PaymentAccessService,
    private readonly allocations: PaymentAllocationsService,
    private readonly receipts: PaymentReceiptsService,
    private readonly media: CommercialMediaService,
  ) {}

  async attachEvidence(actor: Actor, rawId: string, file: Upload | undefined) {
    const id = idText(rawId);
    const existing = await this.txs.db.$transaction(tx => this.access.payment(tx, actor, id, pp.record));
    if (existing.confirmedAt || ['CONFIRMED', 'REVERSED', 'BOUNCED', 'FAILED'].includes(existing.status)) {
      throw new ConflictException('Evidence attachments cannot be modified after confirmation or finalization.');
    }
    const prepared = await this.media.prepare(file, `commercial/payments/${id}/`, actor.sub);
    try {
      return await this.txs.write(async tx => {
        await paymentLock(tx);
        const current = await this.access.payment(tx, actor, id, pp.record);
        if (current.confirmedAt || ['CONFIRMED', 'REVERSED', 'BOUNCED', 'FAILED'].includes(current.status)) {
          throw new ConflictException('Evidence attachments cannot be modified after confirmation or finalization.');
        }
        const media = await tx.media.create({ data: prepared });
        await tx.paymentRecord.update({ where: { id }, data: { evidenceMediaId: media.id, version: { increment: 1 } } });
        await paymentAudit(tx, actor, 'PaymentRecord', id, 'ATTACH_EVIDENCE', { mediaId: media.id, sha256: prepared.checksumSha256 });
        return { mediaId: media.id, originalName: prepared.originalName, checksumSha256: prepared.checksumSha256 };
      });
    } catch (err) {
      await this.media.discard(prepared.storageKey);
      throw err;
    }
  }

  downloadAttachment(actor: Actor, rawId: string) {
    const id = idText(rawId);
    return this.txs.db.$transaction(async tx => {
      const payment = await this.access.payment(tx, actor, id, pp.view);
      if (!payment.evidenceMediaId) throw new NotFoundException('No payment evidence attachment recorded.');
      const media = await tx.media.findUniqueOrThrow({ where: { id: payment.evidenceMediaId } });
      return this.media.download(media);
    });
  }

  async transition(actor: Actor, rawId: string, action: string, input: unknown) {
    const id = idText(rawId);
    const body = object(input ?? {}, ['version', 'reason', 'clearedDate', 'effectiveDate', 'autoAllocate']);
    const act = choice(action, ['submit', 'verify', 'approve', 'reject', 'confirm', 'clear_cheque', 'bounce_cheque', 'fail'] as const, 'payment action');

    return this.txs.write(async tx => {
      if (['confirm', 'clear_cheque', 'bounce_cheque'].includes(act)) await billingLock(tx);
      await paymentLock(tx);
      const row = await this.access.payment(tx, actor, id, this.permFor(act));
      if (act === 'bounce_cheque' && row.confirmedAt) {
        const effectiveDate = body.effectiveDate ? istDateValue(String(body.effectiveDate)) : istDateValue();
        await recordConfirmedChequeBounce(tx, actor, row, body.version, effectiveDate, requiredText(body.reason, 'cheque bounce reason', 480));
        return this.access.payment(tx, actor, id, pp.view);
      }
      if (Number(body.version) !== row.version) throw new ConflictException('Payment record was updated by another user. Refresh and retry.');

      const polRow = await tx.paymentPolicy.findUniqueOrThrow({ where: { id: 1 } });
      const policy = parsePolicyConfig(polRow.configuration);
      const { needsVerify, neededApprovals } = paymentApprovalRequirements(policy, row);
      const round = await latestApprovalRound(tx, row, policy);
      let reviewRound = '';

      const payer = record(row.payerDetails);
      let status = row.status;
      let approvedHash = row.approvedHash;
      let uniqueKey = row.referenceUniqueKey;
      const now = new Date();
      let extraData: Prisma.PaymentRecordUncheckedUpdateInput = {};

      if (act === 'submit') {
        if (!['DRAFT', 'REJECTED'].includes(row.status) && !round.stale) throw new ConflictException('Only draft, rejected or stale payments can be submitted.');
        reviewRound = digest({ paymentId: row.id, version: row.version + 1, approvalRevision: policy.approvalRevision,
          snapshotHash: row.snapshotHash, evidenceMediaId: row.evidenceMediaId });
        await assertFinancialPeriodOpen(tx, row.effectiveDate);
        if (row.methodKind !== 'CASH') requireNonCashReference(row.methodKind, payer.referenceRaw);
        if (row.methodKind === 'CHEQUE' && (!string(payer.chequeDate) || !string(payer.chequeBank))) {
          throw new ConflictException('Cheque date and drawer bank are required before submitting a cheque.');
        }
        approvedHash = null;
        extraData = { verifiedById: null, verifiedAt: null, approvedAt: null };
        status = needsVerify ? PaymentStatus.PENDING_VERIFICATION : PaymentStatus.PENDING_APPROVAL;
      } else if (act === 'verify') {
        if (row.status !== PaymentStatus.PENDING_VERIFICATION) throw new ConflictException('Payment is not awaiting verification.');
        await this.recordReview(tx, actor, row, requireCurrentApprovalRound(round), 'VERIFY', true, body.reason);
        status = PaymentStatus.PENDING_APPROVAL;
        extraData = { verifiedById: actor.sub, verifiedAt: now };
      } else if (act === 'approve') {
        if (row.status !== PaymentStatus.PENDING_APPROVAL && !(row.status === PaymentStatus.PENDING_VERIFICATION && !needsVerify)) {
          throw new ConflictException('Payment is not awaiting approval.');
        }
        if (row.creatorId === actor.sub) throw new ConflictException('Creator cannot approve their own payment.');
        if (row.verifiedById && row.verifiedById === actor.sub) {
          throw new ConflictException('Verifier cannot approve the same payment verification snapshot.');
        }
        const reviewHash = requireCurrentApprovalRound(round);
        if (needsVerify && !row.verifiedAt) throw new ConflictException('Payment verification is required.');
        await this.recordReview(tx, actor, row, reviewHash, 'APPROVE', true, body.reason);
        const approvalCount = row.reviews.filter(r => r.approved && !string(r.reason).startsWith('[VERIFY]') && r.snapshotHash === reviewHash).length + 1;
        if (approvalCount >= neededApprovals) {
          status = PaymentStatus.APPROVED;
          approvedHash = row.snapshotHash;
          extraData = { approvedAt: now };
        }
      } else if (act === 'reject') {
        if (!['PENDING_VERIFICATION', 'PENDING_APPROVAL', 'APPROVED'].includes(row.status)) throw new ConflictException('Cannot reject payment in current status.');
        const reason = requiredText(body.reason, 'rejection reason', 480);
        await this.recordReview(tx, actor, row, requireCurrentApprovalRound(round), 'APPROVE', false, reason);
        status = PaymentStatus.REJECTED;
        approvedHash = null;
        uniqueKey = null;
      } else if (act === 'confirm') {
        requireCurrentApprovalRound(round);
        if (row.status !== PaymentStatus.APPROVED || row.approvedHash !== row.snapshotHash || digest(row.snapshot) !== row.snapshotHash) {
          throw new ConflictException('Confirmation requires a valid unmodified approval.');
        }
        await assertFinancialPeriodOpen(tx, row.effectiveDate);
        if (row.methodKind === 'CHEQUE') {
          status = PaymentStatus.PENDING_CLEARANCE;
        } else {
          status = PaymentStatus.CONFIRMED;
          extraData = { unallocatedAmount: fixed(row.amount), confirmedAt: now, confirmedById: actor.sub };
        }
      } else if (act === 'clear_cheque') {
        if (row.methodKind !== 'CHEQUE' || row.status !== PaymentStatus.PENDING_CLEARANCE) {
          throw new ConflictException('Only a pending-clearance cheque can be cleared.');
        }
        requireCurrentApprovalRound(round);
        const clearedDate = body.clearedDate ? istDateValue(String(body.clearedDate)) : istDateValue();
        if (istDateStr(clearedDate) < istDateStr(row.effectiveDate)) {
          throw new ConflictException(`Cheque clearance date ${istDateStr(clearedDate)} cannot precede cheque effective date ${istDateStr(row.effectiveDate)}.`);
        }
        await assertFinancialPeriodOpen(tx, clearedDate);
        status = PaymentStatus.CONFIRMED;
        extraData = { unallocatedAmount: fixed(row.amount), clearedAt: clearedDate, confirmedAt: now, confirmedById: actor.sub };
      } else if (act === 'bounce_cheque') {
        if (row.methodKind !== 'CHEQUE' || row.status !== PaymentStatus.PENDING_CLEARANCE) {
          throw new ConflictException('Only a pending-clearance cheque can be bounced without a financial reversal.');
        }
        const reason = requiredText(body.reason, 'cheque bounce reason', 480);
        const bounceDate = body.effectiveDate ? istDateValue(String(body.effectiveDate)) : istDateValue();
        if (bounceDate < row.effectiveDate) throw new ConflictException('Cheque bounce cannot precede its effective date.');
        await assertFinancialPeriodOpen(tx, bounceDate);
        status = PaymentStatus.BOUNCED;
        uniqueKey = null;
        await paymentAudit(tx, actor, 'PaymentRecord', id, 'RECORD_UNCLEARED_CHEQUE_BOUNCE', { reason, bounceOn: istDateStr(bounceDate) });
      } else if (act === 'fail') {
        if (['CONFIRMED', 'REVERSED', 'BOUNCED', 'FAILED'].includes(row.status)) throw new ConflictException('Cannot fail finalized payment.');
        requiredText(body.reason, 'failure reason', 480);
        status = PaymentStatus.FAILED;
        uniqueKey = null;
      }

      const updated = await tx.paymentRecord.update({
        where: { id },
        data: { status, approvedHash, referenceUniqueKey: uniqueKey, version: { increment: 1 }, ...extraData },
      });

      if (status === PaymentStatus.CONFIRMED && row.status !== PaymentStatus.CONFIRMED) {
        await this.receipts.issueForConfirmedPayment(tx, actor, updated);
        if (optionalBool(body.autoAllocate) === true) {
          await this.allocations.allocateOldestInTx(
            tx, actor, updated, D(updated.amount), null,
            operationDigest(`autoconf-${id}`), 'Opt-in auto-allocation at confirmation',
          );
        }
      }
      await paymentAudit(tx, actor, 'PaymentRecord', id, act.toUpperCase(), {
        status, referenceUniqueKey: uniqueKey,
        ...(reviewRound ? { reviewRound, approvalRevision: policy.approvalRevision,
          paymentSnapshotHash: row.snapshotHash, evidenceMediaId: row.evidenceMediaId } : {}),
      });
      return this.access.payment(tx, actor, id, pp.view);
    });
  }

  private async recordReview(
    tx: Tx,
    actor: Actor,
    row: { id: string; snapshotHash: string; reviews: { actorId: string; snapshotHash: string; reason: string | null }[] },
    reviewHash: string,
    stage: 'VERIFY' | 'APPROVE',
    approved: boolean,
    reason?: unknown,
  ) {
    const prefix = `[${stage}] `;
    if (row.reviews.some(r => r.actorId === actor.sub && r.snapshotHash === reviewHash && (stage === 'VERIFY' ? string(r.reason).startsWith('[VERIFY]') : !string(r.reason).startsWith('[VERIFY]')))) {
      throw new ConflictException(`You have already submitted a ${stage.toLowerCase()} decision for this snapshot.`);
    }
    await tx.paymentReview.create({
      data: { paymentId: row.id, actorId: actor.sub, snapshotHash: reviewHash, approved, reason: `${prefix}${reason ? String(reason) : ''}`.slice(0, 500) },
    });
  }

  private permFor(act: string) {
    if (act === 'verify' || act === 'clear_cheque' || act === 'bounce_cheque') return pp.verify;
    if (act === 'approve' || act === 'reject') return pp.approve;
    if (act === 'confirm') return pp.confirm;
    return pp.record;
  }
}
