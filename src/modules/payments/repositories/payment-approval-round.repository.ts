import { ConflictException } from '@nestjs/common';
import type { PaymentRecord } from '../../../generated/prisma/client';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import type { Tx } from '../../settings/services/settings-store.service';
import { parsePolicyConfig, type PaymentPolicyConfig } from '../services/payment-policy.service';
import { D } from '../utils/payment-values.util';

type ReviewPayment = Pick<PaymentRecord, 'id' | 'amount' | 'snapshotHash' | 'evidenceMediaId' | 'paymentMethodId' | 'status'>;
const reviewable = ['PENDING_VERIFICATION', 'PENDING_APPROVAL', 'APPROVED', 'PENDING_CLEARANCE'];

export function paymentApprovalRequirements(policy: PaymentPolicyConfig, payment: ReviewPayment) {
  const applicable = policy.approvalRules.filter(rule => rule.target === 'PAYMENT' &&
    D(payment.amount).gte(rule.minAmount) &&
    (!rule.paymentMethodIds.length || rule.paymentMethodIds.includes(payment.paymentMethodId)));
  return {
    needsVerify: applicable.length === 0 || applicable.some(rule => rule.requireVerification),
    neededApprovals: Math.max(1, ...applicable.map(rule => rule.minApprovals)),
  };
}

export async function latestApprovalRound(tx: Tx, payment: ReviewPayment, policy: PaymentPolicyConfig) {
  if (!reviewable.includes(payment.status)) return { stale: false, hash: '' };
  const submission = await tx.auditLog.findFirst({
    where: { module: 'payments', entityType: 'PaymentRecord', entityId: payment.id, action: 'UPDATE', newValues: { path: '$.event', equals: 'SUBMIT' } },
    select: { newValues: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  const values = record(submission?.newValues);
  const hash = string(values.reviewRound);
  return {
    stale: !hash || Number(values.approvalRevision) !== policy.approvalRevision ||
      string(values.paymentSnapshotHash) !== payment.snapshotHash ||
      (values.evidenceMediaId ?? null) !== payment.evidenceMediaId,
    hash,
  };
}

export function requireCurrentApprovalRound(round: Awaited<ReturnType<typeof latestApprovalRound>>) {
  if (!round.hash || round.stale) {
    throw new ConflictException('Payment details or approval rules changed. Restart review before posting.');
  }
  return round.hash;
}

export async function paymentApprovalRestartRequired(tx: Tx, payment: ReviewPayment) {
  if (!reviewable.includes(payment.status)) return false;
  const policy = await tx.paymentPolicy.findUniqueOrThrow({ where: { id: 1 }, select: { configuration: true } });
  return (await latestApprovalRound(tx, payment, parsePolicyConfig(policy.configuration))).stale;
}
