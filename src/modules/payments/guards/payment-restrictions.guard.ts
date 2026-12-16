import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { D, fixed } from '../../quotations/utils/quotation-calculation.util';
import { requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { parsePolicyConfig } from '../services/payment-policy.service';
import { paymentLock } from '../services/payment-access.service';
import { withoutChequeHold } from '../repositories/payment-cheque-hold.repository';
import { istDateValue } from './financial-periods.guard';
import { collectedForAgreementLines } from '../repositories/payment-restriction-lines.repository';
import { paymentAudit, pp } from '../repositories/payment-audit.repository';

export type RestrictionScope =
  | 'PROJECT_COMMENCEMENT'
  | 'COURSE_ENROLLMENT'
  | 'COURSE_COMMENCEMENT'
  | 'INTERNSHIP_COMMENCEMENT';

const scopePolicyKey: Record<RestrictionScope, keyof ReturnType<typeof parsePolicyConfig>['operationalRestrictions']> = {
  PROJECT_COMMENCEMENT: 'projectCommencement',
  COURSE_ENROLLMENT: 'courseEnrollment',
  COURSE_COMMENCEMENT: 'courseCommencement',
  INTERNSHIP_COMMENCEMENT: 'internshipCommencement',
};

/**
 * Pure transactional operational payment gate.
 * Disabled by default in payment_policy; always excludes FREE / STIPEND_BASED internships.
 */
export async function enforceOperationalPaymentRestriction(
  tx: Tx,
  actor: Actor,
  params: {
    scope: RestrictionScope;
    entityType: string;
    entityId: string;
    agreementWhere: Prisma.BillingAgreementWhereInput;
    agreementLineKey?: string;
    appliesOn?: Date;
    overrideReason?: unknown;
    arrangementType?: string | null;
    fallbackNetTotal?: unknown;
    hasOverridePermission: boolean;
  },
) {
  if (params.arrangementType === 'FREE' || params.arrangementType === 'STIPEND_BASED') return;

  await paymentLock(tx);
  const pol = await tx.paymentPolicy.findUnique({ where: { id: 1 } });
  if (!pol) return;
  const config = parsePolicyConfig(pol.configuration);
  if (!config.operationalRestrictions[scopePolicyKey[params.scope]]) return;

  const requiredPct = D(config.operationalRestrictions.requiredPercent || '0');
  if (requiredPct.lte(0)) return;

  const agreements = await tx.billingAgreement.findMany({
    where: params.agreementWhere,
    include: { lines: { orderBy: { id: 'asc' }, select: { id: true, lineKey: true, total: true, reduction: true } } },
  });
  const agreementIds = agreements.map(a => a.id);
  const lines = agreements.flatMap(agreement => agreement.lines).filter(line =>
    params.agreementLineKey === undefined || line.lineKey === params.agreementLineKey);
  const fallback = params.fallbackNetTotal ? D(String(params.fallbackNetTotal)) : D();
  const netContractTotal = lines.length
    ? lines.reduce((sum, line) => sum.plus(D(line.total).minus(line.reduction)), D()) : fallback;
  if (netContractTotal.lte(0)) return;

  const requiredAmount = netContractTotal.mul(requiredPct).div(100).toDecimalPlaces(2);

  const collected = params.agreementLineKey === undefined
    ? await collectedForAgreements(tx, agreementIds)
    : await collectedForAgreementLines(tx, agreements, new Set(lines.map(line => line.id)), params.appliesOn ?? istDateValue());
  if (collected.gte(requiredAmount)) return;

  if (params.overrideReason !== undefined && String(params.overrideReason).trim()) {
    if (!params.hasOverridePermission) {
      throw new ForbiddenException(`Permission ${pp.overrideRestriction} is required to override operational payment gates.`);
    }
    const reason = requiredText(params.overrideReason, 'payment restriction override reason', 500);
    await tx.operationalPaymentOverride.create({
      data: {
        entityType: params.entityType, entityId: params.entityId, agreementId: agreementIds[0] ?? null,
        requiredAmount: fixed(requiredAmount), paidAmount: fixed(collected.gt(0) ? collected : D()),
        actorId: actor.sub, reason: `[${params.scope}] ${reason}`.slice(0, 500),
      },
    });
    await paymentAudit(tx, actor, params.entityType, params.entityId, 'OPERATIONAL_PAYMENT_OVERRIDE', {
      scope: params.scope, requiredAmount: fixed(requiredAmount), paidAmount: fixed(collected), reason,
    });
    return;
  }
  throw new ConflictException(
    `Operational payment threshold (${fixed(requiredPct)}% = INR ${fixed(requiredAmount)}) is unmet (verified paid: INR ${fixed(collected)}). Collect payment or apply authorized override.`,
  );
}

async function collectedForAgreements(tx: Tx, agreementIds: string[]) {
  const directPayments = await tx.paymentRecord.findMany({
    where: { agreementId: { in: agreementIds }, status: 'CONFIRMED', isSimulated: false, confirmedAt: { not: null }, ...withoutChequeHold },
    select: { id: true, allocatedAmount: true, unallocatedAmount: true },
  });
  const directIds = new Set(directPayments.map(p => p.id));
  const claimInvoices = await tx.billingClaim.findMany({
    where: { line: { agreementId: { in: agreementIds } }, invoice: { status: 'ISSUED', kind: { in: ['INVOICE', 'BILL_OF_SUPPLY', 'DEBIT_NOTE'] } } },
    select: { invoiceId: true },
    distinct: ['invoiceId'],
  });
  const invoiceIds = claimInvoices.map(c => c.invoiceId);
  const invoiceAllocs = invoiceIds.length
    ? await tx.paymentAllocation.findMany({
        where: { invoiceId: { in: invoiceIds }, payment: { status: 'CONFIRMED', isSimulated: false, confirmedAt: { not: null }, ...withoutChequeHold } },
        select: { paymentId: true, eventType: true, amount: true },
      })
    : [];

  let collected = directPayments.reduce((sum, p) => sum.plus(D(p.allocatedAmount).plus(p.unallocatedAmount)), D());
  for (const ev of invoiceAllocs) {
    if (directIds.has(ev.paymentId)) continue;
    collected = (ev.eventType === 'ALLOCATE' || ev.eventType === 'ADVANCE_APPLY')
      ? collected.plus(ev.amount)
      : collected.minus(ev.amount);
  }
  return collected;
}

/** Permission check matching CatalogAccessService explicit DENY / Super Admin semantics. */
export async function actorHasOverridePermission(tx: Tx, actor: Actor): Promise<boolean> {
  if (!actor?.sub) return false;
  if (actor.userType === 'SUPER_ADMIN') return true;
  if (actor.userType !== 'EMPLOYEE') return false;
  const permission = { code: pp.overrideRestriction, status: 'ACTIVE' as const };
  const direct = await tx.userPermission.findFirst({ where: { userId: actor.sub, permission }, select: { effect: true } });
  if (direct?.effect === 'DENY') return false;
  if (direct?.effect === 'ALLOW') return true;
  const roleGrant = await tx.rolePermission.findFirst({
    where: { permission, role: { status: 'ACTIVE', deletedAt: null, users: { some: { userId: actor.sub } } } },
    select: { dataScope: true },
  });
  return Boolean(roleGrant);
}
