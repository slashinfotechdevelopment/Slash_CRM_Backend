import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { amountLimit } from '../../quotations/utils/quotation-calculation.util';
import { bad, choice, decimal, idText, integer, object, optionalBool } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { pp, paymentAudit } from '../repositories/payment-audit.repository';
import { PaymentAccessService, paymentLock } from './payment-access.service';
import { digest, json } from '../utils/payment-values.util';

export type ApprovalRule = {
  target: 'PAYMENT' | 'REFUND' | 'REVERSAL';
  minAmount: string;
  requireVerification: boolean;
  minApprovals: number;
  paymentMethodIds: string[];
};

export type PaymentPolicyConfig = {
  autoAllocateDefault: boolean;
  approvalRules: ApprovalRule[];
  approvalRevision: number;
  operationalRestrictions: {
    projectCommencement: boolean;
    courseEnrollment: boolean;
    courseCommencement: boolean;
    internshipCommencement: boolean;
    requiredPercent: string;
  };
  agingBuckets: number[];
  gateway: {
    provider: 'NONE' | 'RAZORPAY';
    liveEnabled: boolean;
    simulationEnabled: boolean;
  };
};

export function isSimulationEnvironmentPermitted(): boolean {
  const env = String(process.env.NODE_ENV ?? '').trim().toLowerCase();
  return env === 'development' || env === 'test';
}

export function parsePolicyConfig(raw: unknown): PaymentPolicyConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const ops = src.operationalRestrictions && typeof src.operationalRestrictions === 'object'
    ? (src.operationalRestrictions as Record<string, unknown>) : {};
  const gw = src.gateway && typeof src.gateway === 'object' ? (src.gateway as Record<string, unknown>) : {};
  const rawBuckets = Array.isArray(src.agingBuckets) ? src.agingBuckets.map(Number).filter(n => Number.isInteger(n) && n > 0 && n <= 3650) : [];
  const agingBuckets = rawBuckets.length >= 2 ? [...new Set(rawBuckets)].sort((a, b) => a - b) : [30, 60, 90];
  const rules: ApprovalRule[] = Array.isArray(src.approvalRules)
    ? src.approvalRules.map((item: unknown) => {
        const r = object(item, ['target', 'minAmount', 'requireVerification', 'minApprovals', 'paymentMethodIds']);
        const target = choice(r.target ?? 'PAYMENT', ['PAYMENT', 'REFUND', 'REVERSAL'] as const, 'rule target');
        if (r.paymentMethodIds !== undefined && (!Array.isArray(r.paymentMethodIds) || r.paymentMethodIds.length > 50)) bad('approval rule payment methods');
        const paymentMethodIds = Array.isArray(r.paymentMethodIds) ? [...new Set(r.paymentMethodIds.map(idText))].sort() : [];
        if (target !== 'PAYMENT' && paymentMethodIds.length) bad('payment method selection on a payment approval rule');
        return {
          target, paymentMethodIds,
          minAmount: decimal(r.minAmount ?? '0', 'rule threshold', 2, amountLimit).toFixed(2),
          requireVerification: optionalBool(r.requireVerification) ?? true,
          minApprovals: integer(r.minApprovals ?? 1, 'minimum approvals', 1, 5),
        };
      })
    : [];
  const provider = choice(gw.provider ?? 'NONE', ['NONE', 'RAZORPAY'] as const, 'gateway provider');
  return {
    autoAllocateDefault: Boolean(src.autoAllocateDefault),
    approvalRules: rules,
    approvalRevision: typeof src.approvalRevision === 'number' && Number.isSafeInteger(src.approvalRevision)
      ? Math.max(0, src.approvalRevision) : 0,
    operationalRestrictions: {
      projectCommencement: Boolean(ops.projectCommencement),
      courseEnrollment: Boolean(ops.courseEnrollment),
      courseCommencement: Boolean(ops.courseCommencement),
      internshipCommencement: Boolean(ops.internshipCommencement),
      requiredPercent: decimal(ops.requiredPercent ?? '0', 'required payment percent', 2, '100').toFixed(2),
    },
    agingBuckets,
    gateway: {
      provider,
      liveEnabled: Boolean(gw.liveEnabled) && false, // Live credentials remain unconfigured; never enable automatically
      simulationEnabled: Boolean(gw.simulationEnabled),
    },
  };
}

@Injectable()
export class PaymentPolicyService {
  constructor(
    private readonly txs: QuotationTransactionsService,
    private readonly access: PaymentAccessService,
  ) {}

  async current(tx: Tx): Promise<{ version: number; config: PaymentPolicyConfig }> {
    const row = await tx.paymentPolicy.findUniqueOrThrow({ where: { id: 1 } });
    return { version: row.version, config: parsePolicyConfig(row.configuration) };
  }

  async get(actor: Actor) {
    return this.txs.db.$transaction(async tx => {
      await this.access.requireGlobal(tx, actor, pp.view);
      return { ...await this.current(tx), paymentMethods: await this.paymentMethods(tx) };
    });
  }

  async update(actor: Actor, input: unknown) {
    const body = object(input, ['version', 'autoAllocateDefault', 'approvalRules', 'operationalRestrictions', 'agingBuckets', 'gateway']);
    return this.txs.write(async tx => {
      await paymentLock(tx);
      await this.access.requireGlobal(tx, actor, pp.configure);
      const existing = await tx.paymentPolicy.findUniqueOrThrow({ where: { id: 1 } });
      if (Number(body.version) !== existing.version) {
        throw new ConflictException('Payment policy was updated by another user. Refresh and retry.');
      }
      const prev = parsePolicyConfig(existing.configuration);
      const reqGw = body.gateway && typeof body.gateway === 'object' ? (body.gateway as Record<string, unknown>) : undefined;
      if (reqGw?.liveEnabled === true) {
        throw new ConflictException('Live payment gateway integration is disabled until provider API keys and webhook secrets are configured.');
      }
      if (reqGw?.simulationEnabled === true && !isSimulationEnvironmentPermitted()) {
        throw new ConflictException('Demo gateway simulation can only be enabled in explicit development or test environments.');
      }
      if (body.approvalRules !== undefined && (!Array.isArray(body.approvalRules) || body.approvalRules.length > 100)) bad('approval rules');
      const merged = parsePolicyConfig({
        autoAllocateDefault: body.autoAllocateDefault !== undefined ? optionalBool(body.autoAllocateDefault) : prev.autoAllocateDefault,
        approvalRules: body.approvalRules !== undefined ? body.approvalRules : prev.approvalRules,
        operationalRestrictions: body.operationalRestrictions !== undefined ? body.operationalRestrictions : prev.operationalRestrictions,
        agingBuckets: body.agingBuckets !== undefined ? body.agingBuckets : prev.agingBuckets,
        gateway: {
          provider: reqGw?.provider ?? prev.gateway.provider,
          liveEnabled: false,
          simulationEnabled: reqGw?.simulationEnabled !== undefined ? optionalBool(reqGw.simulationEnabled) : prev.gateway.simulationEnabled,
        },
      });
      if (!Array.isArray(merged.agingBuckets) || merged.agingBuckets.length < 2) bad('aging buckets');
      const previousIds = new Set(prev.approvalRules.flatMap(rule => rule.paymentMethodIds));
      const added = [...new Set(merged.approvalRules.flatMap(rule => rule.paymentMethodIds))].filter(id => !previousIds.has(id));
      if (added.length && added.length !== await tx.paymentMethod.count({ where: { id: { in: added }, status: 'ACTIVE' } })) {
        bad('active payment methods on approval rules');
      }
      const canonical = (rules: ApprovalRule[]) => [...new Set(rules.filter(rule => rule.target === 'PAYMENT').map(rule => digest(rule)))].sort().join();
      merged.approvalRevision = prev.approvalRevision + Number(canonical(prev.approvalRules) !== canonical(merged.approvalRules));
      const next = await tx.paymentPolicy.update({
        where: { id: 1 },
        data: { version: { increment: 1 }, configuration: json(merged) as Prisma.InputJsonObject },
      });
      await paymentAudit(tx, actor, 'PaymentPolicy', '1', 'UPDATE_POLICY', { version: next.version, ...merged });
      return { version: next.version, config: merged, paymentMethods: await this.paymentMethods(tx) };
    });
  }

  private paymentMethods(tx: Tx) {
    return tx.paymentMethod.findMany({ select: { id: true, code: true, name: true, status: true }, orderBy: { name: 'asc' } });
  }
}
