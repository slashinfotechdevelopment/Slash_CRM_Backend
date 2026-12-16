import { ConflictException, Injectable } from '@nestjs/common';
import { BillingKind } from '../../../generated/prisma/enums';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { DocumentNumberingService } from '../../settings/documents/services/document-numbering.service';
import { SettingsStoreService, type Actor, type Tx } from '../../settings/services/settings-store.service';
import { checkVersion, choice, idText, object, requiredText } from '../../settings/utils/settings-input.util';
import { D } from '../../quotations/utils/quotation-calculation.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { BillingAccessService, billingAudit, billingLock, p } from './billing-access.service';
import { applyIssuedCredit, assertCreditWindow } from './billing-adjustments.service';
import { releaseExcessAllocationsForCredit } from '../repositories/billing-credit-release.repository';
import { previewDay } from '../../settings/documents/services/document-numbering.service';
import { assertFinancialPeriodOpen } from '../../payments/guards/financial-periods.guard';
import { issuedSupply, requireEffectiveSupplyTax } from '../utils/billing-supply.util';
import { BillingDocumentsService } from './billing-documents.service';
import { BillingPartiesService } from './billing-parties.service';
import { BillingPolicyService, requireIndependent } from './billing-policy.service';
import { digest, statutory } from '../utils/billing-values.util';

export const transitions = ['submit', 'approve', 'reject', 'withdraw', 'issue', 'cancel'] as const;
const permissions = { submit: p.edit, approve: p.approve, reject: p.approve, withdraw: p.edit, issue: p.issue, cancel: p.cancel };

@Injectable()
export class BillingLifecycleService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: BillingAccessService,
    private readonly policy: BillingPolicyService, private readonly numbers: DocumentNumberingService,
    private readonly settings: SettingsStoreService, private readonly parties: BillingPartiesService, private readonly documents: BillingDocumentsService) {}

  change(actor: Actor, rawId: string, rawAction: string, input: unknown) {
    const id = idText(rawId), event = choice(rawAction, transitions, 'invoice action');
    const body = object(input, ['version', 'reason', 'issuance']);
    return this.txs.write(async tx => {
      if (event === 'issue') {
        await this.access.owner(tx, actor, p.issue);
        await this.settings.lockInstallation(tx);
      }
      await billingLock(tx);
      const row = await this.access.invoice(tx, actor, id, permissions[event]);
      if (event === 'issue' && row.status === 'ISSUED') return row;
      checkVersion(body.version, row.version);
      const snapshot = record(row.financial);
      if (digest(row.financial) !== row.financialHash) throw new ConflictException('Financial snapshot integrity check failed.');
      const policy = await this.policy.current(tx);
      if (event === 'issue') return this.issue(tx, actor, row, policy, body.issuance);
      let status = row.status;
      const covers = () => this.policy.requireCoverage(tx, policy, { ...row, financial: this.approvable(snapshot) });
      if (event === 'submit' && row.status === 'DRAFT') {
        await covers();
        status = 'PENDING_APPROVAL';
      } else if ((event === 'approve' || event === 'reject') && row.status === 'PENDING_APPROVAL') {
        requireIndependent(actor, row.creatorId);
        if (row.reviews.some(review => review.actorId === actor.sub && review.financialHash === row.financialHash))
          throw new ConflictException('This reviewer has already decided on this snapshot.');
        const reason = event === 'reject' ? requiredText(body.reason, 'rejection reason', 500) : undefined;
        const review = await tx.billingReview.create({ data: { invoiceId: id, actorId: actor.sub,
          approved: event === 'approve', financialHash: row.financialHash, reason } });
        row.reviews.push(review);
        status = event === 'reject' ? 'REJECTED' : await covers() ? 'APPROVED' : 'PENDING_APPROVAL';
      } else if (event === 'withdraw' && ['DRAFT', 'PENDING_APPROVAL', 'REJECTED', 'APPROVED'].includes(row.status)) {
        status = 'WITHDRAWN';
        if (statutory(row.kind) && row.kind !== 'CREDIT_NOTE')
          for (const claim of row.claims) await tx.billingAgreementLine.update({ where: { id: claim.lineId },
            data: { reserved: { decrement: claim.total } } });
      } else if (event === 'cancel' && row.status === 'ISSUED' && !statutory(row.kind)) {
        requiredText(body.reason, 'cancellation reason', 500);
        status = 'CANCELLED';
      } else {
        throw new ConflictException('The current document status does not allow this action. Issued statutory documents require adjustments.');
      }
      const saved = await tx.billingInvoice.update({ where: { id }, data: { status, version: { increment: 1 },
        approvedHash: status === 'APPROVED' ? row.financialHash : status === 'CANCELLED' ? row.approvedHash : null } });
      await billingAudit(tx, actor, 'BillingInvoice', id, event.toUpperCase(), {
        status, financialHash: row.financialHash, reason: string(body.reason).slice(0, 500) });
      return saved;
    });
  }

  private approvable(snapshot: Record<string, unknown>) {
    return { total: string(snapshot.total), discountPercent: string(snapshot.discountPercent),
      policyVersion: Number(snapshot.policyVersion) };
  }

  private async issue(tx: Tx, actor: Actor, row: Awaited<ReturnType<BillingAccessService['invoice']>>,
    policy: Awaited<ReturnType<BillingPolicyService['current']>>, input: unknown) {
    const snapshot = record(row.financial);
    if (row.status !== 'APPROVED' || row.approvedHash !== row.financialHash ||
      !await this.policy.requireCoverage(tx, policy, { ...row, financial: this.approvable(snapshot) }))
      throw new ConflictException('Issuance requires current independent approval coverage.');
    const isStatutory = statutory(row.kind) && snapshot.taxEffect !== 'COMMERCIAL_ONLY';
    if (isStatutory && row.kind !== BillingKind.BILL_OF_SUPPLY && policy.eInvoice !== 'NOT_REQUIRED')
      throw new ConflictException('A documented e-invoice determination without an IRN requirement is required.');
    const current = await this.parties.resolve(tx, row.clientId, record(snapshot.address).id, snapshot.place, row.kind);
    const frozen = { client: snapshot.client, address: snapshot.address, organization: snapshot.organization,
      configuredTerms: snapshot.configuredTerms, place: snapshot.place };
    if (digest(frozen) !== digest(current)) throw new ConflictException('The approved billing details changed. Prepare a revised draft.');
    const issuedAt = new Date();
    const issuance = issuedSupply(row.kind, input, issuedAt);
    await assertFinancialPeriodOpen(tx, issuance?.supplyOn || string(snapshot.supplyOn) || previewDay(undefined));
    if (row.kind === 'CREDIT_NOTE') {
      if (isStatutory) assertCreditWindow(string(snapshot.supplyOn), string(snapshot.annualReturnFiledOn) || null, previewDay(undefined));
      await applyIssuedCredit(tx, row.claims, snapshot.mode);
    }
    if (issuance) await requireEffectiveSupplyTax(tx, issuance, row.claims);
    const official = await this.numbers.allocate(tx, row.kind, 'billing-' + row.id, issuedAt);
    if (isStatutory && !/^[A-Za-z0-9/-]{1,16}$/.test(official.number))
      throw new ConflictException('Configure a statutory invoice number of at most 16 permitted characters.');
    if (row.kind === 'CREDIT_NOTE') {
      await releaseExcessAllocationsForCredit(tx, actor, { id: row.id, originalId: row.originalId, number: official.number }, D(string(snapshot.total)));
    }
    if (isStatutory && row.kind !== 'CREDIT_NOTE') {
      for (const claim of row.claims) await tx.billingAgreementLine.update({ where: { id: claim.lineId },
        data: { reserved: { decrement: claim.total }, billed: { increment: claim.total } } });
    }
    const saved = await tx.billingInvoice.update({ where: { id: row.id }, data: {
      status: 'ISSUED', number: official.number, issuedAt, version: { increment: 1 },
      integrationStatus: isStatutory ? 'NOT_REQUIRED' : 'NOT_APPLICABLE',
    } });
    await this.documents.queue(tx, saved, issuance);
    await billingAudit(tx, actor, 'BillingInvoice', row.id, 'ISSUE', { number: official.number,
      financialHash: row.financialHash, eInvoicePolicyVersion: policy.version, issuance });
    return saved;
  }
}
