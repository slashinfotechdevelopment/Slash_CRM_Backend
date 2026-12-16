import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { BillingKind } from '../../../generated/prisma/enums';
import { D } from '../../quotations/utils/quotation-calculation.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { bad, checkVersion, choice, decimal, integer, object, requiredText } from '../../settings/utils/settings-input.util';
import { SettingsStoreService, type Actor, type Tx } from '../../settings/services/settings-store.service';
import { BillingAccessService, billingAudit, billingLock, p } from './billing-access.service';
import { money } from '../utils/billing-values.util';

type Rule = { kind: BillingKind; amount: string; discount: string; independentApprovals: number };
type Configuration = { eInvoice: 'UNASSESSED' | 'NOT_REQUIRED' | 'REQUIRED'; eligibilityEvidence: string;
  rounding: 'PAISE' | 'RUPEE'; rules: Rule[] };

@Injectable()
export class BillingPolicyService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly settings: SettingsStoreService,
    private readonly access: BillingAccessService) {}

  async current(tx: Tx) {
    const rows = await tx.$queryRaw<{ version: number; configuration: string | Configuration }[]>`
      SELECT version, configuration FROM billing_policy WHERE id = 1`;
    const row = rows[0];
    if (!row) throw new ConflictException('Billing policy is unavailable.');
    return { version: row.version,
      ...(typeof row.configuration === 'string' ? JSON.parse(row.configuration) as Configuration : row.configuration) };
  }

  read(actor: Actor) {
    return this.settings.read(actor, p.rules, tx => this.current(tx));
  }

  save(actor: Actor, input: unknown) {
    const body = object(input, ['version', 'eInvoice', 'eligibilityEvidence', 'rounding', 'rules']);
    const eInvoice = choice(body.eInvoice, ['UNASSESSED', 'NOT_REQUIRED', 'REQUIRED'], 'e-invoice applicability');
    const rounding = choice(body.rounding, ['PAISE', 'RUPEE'], 'invoice rounding');
    const eligibilityEvidence = eInvoice === 'UNASSESSED' ? '' :
      requiredText(body.eligibilityEvidence, 'documented GST e-invoice determination', 1000);
    if (!Array.isArray(body.rules) || body.rules.length > 30) bad('approval rules');
    const rules = body.rules.map(entry => {
      const rule = object(entry, ['kind', 'amount', 'discount', 'independentApprovals']);
      return { kind: choice(rule.kind, Object.values(BillingKind), 'document type'), amount: money(rule.amount).toFixed(2),
        discount: decimal(rule.discount, 'discount percent', 4, '100').toString(),
        independentApprovals: integer(rule.independentApprovals, 'independent approvals', 1, 5) };
    });
    return this.txs.write(async tx => {
      await billingLock(tx);
      await this.settings.allow(tx, actor, p.rules);
      const prior = await this.current(tx);
      checkVersion(body.version, prior.version);
      const configuration = { eInvoice, eligibilityEvidence, rounding, rules };
      await tx.$executeRaw`UPDATE billing_policy SET version = version + 1,
        configuration = ${JSON.stringify(configuration)} WHERE id = 1`;
      await billingAudit(tx, actor, 'BillingPolicy', '1', 'POLICY_UPDATE', { version: prior.version + 1 });
      return this.current(tx);
    });
  }

  async requireCoverage(tx: Tx, policy: Awaited<ReturnType<BillingPolicyService['current']>>, row: {
    id: string; kind: BillingKind; creatorId: string; financialHash: string;
    financial: { total: string; discountPercent: string; policyVersion: number };
    reviews: { approved: boolean; financialHash: string; actorId: string }[];
  }) {
    if (row.financial.policyVersion !== policy.version) throw new ConflictException('Billing policy changed. Revise and resubmit.');
    const amount = D(row.financial.total), discount = D(row.financial.discountPercent);
    const needed = Math.max(1, ...policy.rules.filter(rule => rule.kind === row.kind &&
      amount.gte(rule.amount) && discount.gte(rule.discount)).map(rule => rule.independentApprovals));
    const approved = new Set(row.reviews.filter(review => review.approved &&
      review.financialHash === row.financialHash && review.actorId !== row.creatorId).map(review => review.actorId));
    let eligible = 0;
    for (const id of approved) {
      const active = await tx.user.findFirst({ where: { id, status: 'ACTIVE', deletedAt: null, authenticationRetiredAt: null,
        userType: { code: { in: ['EMPLOYEE', 'SUPER_ADMIN'] }, status: 'ACTIVE' } },
      select: { userType: { select: { code: true } } } });
      if (!active?.userType) continue;
      try {
        await this.access.invoice(tx, { sub: id, userType: active.userType.code }, row.id, p.approve);
        eligible++;
      } catch (error) {
        if (!(error instanceof ForbiddenException) && !(error instanceof NotFoundException)) throw error;
      }
    }
    return eligible >= needed;
  }
}

export function requireIndependent(actor: Actor, creatorId: string) {
  if (actor.sub === creatorId) throw new ForbiddenException('Billing documents require an independent reviewer.');
}
