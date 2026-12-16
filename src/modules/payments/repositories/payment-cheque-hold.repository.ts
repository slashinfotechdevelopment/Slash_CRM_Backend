import { ConflictException } from '@nestjs/common';
import type { PaymentRecord, Prisma } from '../../../generated/prisma/client';
import { checkVersion } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { assertFinancialPeriodOpen, istDateStr } from '../guards/financial-periods.guard';
import { paymentAudit } from './payment-audit.repository';
import { digest } from '../utils/payment-values.util';

const holdStatuses = ['PENDING_APPROVAL', 'APPROVED', 'REJECTED'] as const;
export const chequeHoldWhere: Prisma.PaymentReversalWhereInput = {
  kind: 'CHEQUE_BOUNCE', status: { in: [...holdStatuses] },
};
export const withoutChequeHold: Prisma.PaymentRecordWhereInput = { reversals: { none: chequeHoldWhere } };

export function hasChequeHold(payment: { status: string; reversals: { kind: string; status: string }[] }) {
  return payment.status === 'CONFIRMED' && payment.reversals.some(row =>
    row.kind === 'CHEQUE_BOUNCE' && holdStatuses.some(status => status === row.status));
}

export function assertFundsAvailable(payment: Parameters<typeof hasChequeHold>[0]) {
  if (hasChequeHold(payment)) throw new ConflictException('Funds are on hold pending resolution of a bank-reported cheque bounce.');
}

export async function recordConfirmedChequeBounce(
  tx: Tx, actor: Actor, payment: PaymentRecord, requestVersion: unknown, effectiveDate: Date, reason: string,
) {
  const bounceOn = istDateStr(effectiveDate);
  const operationKey = digest({ action: 'CHEQUE_BOUNCE', paymentId: payment.id, version: Number(requestVersion) });
  const requestHash = digest({ actor: actor.sub, bounceOn, reason });
  const previous = await tx.paymentReversal.findUnique({ where: { operationKey } });
  if (previous) {
    if (previous.requestHash !== requestHash) throw new ConflictException('This cheque bounce was already recorded with different details.');
    return;
  }
  checkVersion(requestVersion, payment.version);
  if (payment.methodKind !== 'CHEQUE' || payment.status !== 'CONFIRMED' || !payment.confirmedAt) {
    throw new ConflictException('Only a cleared and confirmed cheque can enter reversal review.');
  }
  const collectionDate = payment.clearedAt && payment.clearedAt > payment.effectiveDate ? payment.clearedAt : payment.effectiveDate;
  if (bounceOn < istDateStr(collectionDate)) throw new ConflictException('Cheque bounce cannot precede collection or clearance.');
  await assertFinancialPeriodOpen(tx, effectiveDate);
  const open = await tx.paymentReversal.findMany({
    where: { paymentId: payment.id, status: { in: ['PENDING_APPROVAL', 'APPROVED'] } },
    select: { id: true, kind: true },
  });
  if (open.some(row => row.kind === 'CHEQUE_BOUNCE')) throw new ConflictException('This cheque bounce is already under review.');
  if (open.length) {
    await tx.paymentReversal.updateMany({
      where: { id: { in: open.map(row => row.id) } },
      data: { status: 'REJECTED', approvedById: null, approvedAt: null, version: { increment: 1 } },
    });
    await paymentAudit(tx, actor, 'PaymentRecord', payment.id, 'SUPERSEDE_REVERSALS_ON_BOUNCE', { ids: open.map(row => row.id) });
  }
  const result = await tx.paymentReversal.create({
    data: { operationKey, requestHash, paymentId: payment.id, kind: 'CHEQUE_BOUNCE',
      creatorId: actor.sub, effectiveDate, reason, snapshotHash: requestHash, status: 'PENDING_APPROVAL' },
  });
  await paymentAudit(tx, actor, 'PaymentReversal', result.id, 'RECORD_CHEQUE_BOUNCE', { paymentId: payment.id, bounceOn, reason });
  await tx.paymentRecord.update({ where: { id: payment.id }, data: { version: { increment: 1 } } });
}

export async function chequeHoldsAsOf(tx: Tx, paymentIds: string[], through: string, posted: Set<string>) {
  const held = new Set<string>();
  if (!paymentIds.length) return held;
  const reversals = await tx.paymentReversal.findMany({
    where: { paymentId: { in: paymentIds }, kind: 'CHEQUE_BOUNCE' },
    select: { id: true, paymentId: true, effectiveDate: true },
  });
  if (!reversals.length) return held;
  const records = await tx.auditLog.findMany({
    where: { module: 'payments', entityType: 'PaymentReversal', action: 'UPDATE',
      newValues: { path: '$.event', equals: 'RECORD_CHEQUE_BOUNCE' },
      entityId: { in: reversals.map(row => row.id) } },
    select: { entityId: true, newValues: true },
  });
  const dates = new Map(records.map(row => [row.entityId, (row.newValues as { bounceOn?: string } | null)?.bounceOn]));
  for (const reversal of reversals) {
    const bounceOn = dates.get(reversal.id) ?? (reversal.effectiveDate ? istDateStr(reversal.effectiveDate) : null);
    if (bounceOn && bounceOn <= through && !posted.has(reversal.paymentId)) held.add(reversal.paymentId);
  }
  return held;
}
