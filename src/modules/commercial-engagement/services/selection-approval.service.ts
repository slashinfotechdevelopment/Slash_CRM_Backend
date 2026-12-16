import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Quotation, QuotationRevision } from '../../../generated/prisma/client';
import { records } from '../utils/acceptance-values.util';
import { commercialPermissions as p } from '../../commercial-documents/constants/document-permissions.constants';
import { documentProjection, list, record, string } from '../../commercial-documents/utils/document-projection.util';
import { hash } from '../../commercial-documents/services/issued-documents.service';
import { QuotationAccessService } from '../../quotations/services/quotation-access.service';
import { QuotationApprovalPolicyService } from '../../quotations/services/quotation-approval-policy.service';
import { paymentAmounts } from '../../quotations/utils/quotation-calculation.util';
import { termsOf } from '../../quotations/services/quotation-draft.service';
import { quotationPermissions } from '../../quotations/constants/quotation-permissions.constants';
import { openValidity } from '../../quotations/services/quotation-snapshot.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { bad, choice, idText, object, requiredText } from '../../settings/utils/settings-input.util';
import { type Actor, SettingsStoreService, type Tx } from '../../settings/services/settings-store.service';

export function optionalKeys(value: unknown) {
  if (!Array.isArray(value) || value.length > 200) bad('optional item selection');
  return value.map(key => requiredText(key, 'item key', 40, /^[A-Za-z0-9_-]+$/)).sort();
}

@Injectable()
export class SelectionApprovalService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly policy: QuotationApprovalPolicyService,
    private readonly access: QuotationAccessService, private readonly settings: SettingsStoreService) {}

  async evaluate(tx: Tx, quote: Quotation, row: QuotationRevision, keys: string[], documentHash: string, actorId?: string) {
    const items = await tx.quotationItem.findMany({ where: { revisionId: row.id }, orderBy: [{ sortOrder: 'asc' }, { key: 'asc' }] });
    const terms = termsOf(row), issued = record(row.issuedSnapshot);
    const { configuredTerms: _configuredTerms, ...frozenTerms } = record(issued.terms);
    const normalized = items.map(item => ({ item: item.input, tax: item.taxSnapshot, catalog: item.sourceSnapshot }));
    if (records(issued.items) !== records(normalized) || records(frozenTerms) !== records(terms) || issued.currency !== row.currency)
      throw new ConflictException('The immutable issued configuration requires reconciliation.');
    const checked = await this.policy.coverage(tx, quote, row, items, terms.overallDiscount, keys);
    if (!checked.totals.selected.items.length) bad('empty payable selection');
    const payment = paymentAmounts(checked.totals.selected.grandTotal, terms.advance);
    const view = documentProjection({ ...issued, totals: { ...checked.totals, payment } }, 'QUOTATION');
    const configuration = { schemaVersion: 1, number: view.number, revision: view.revision, currency: view.currency,
      selectedOptionalKeys: checked.totals.selectedOptionalKeys, items: view.items.filter(item => item.selected),
      totals: view.totals, payment, terms: view.terms, documentHash };
    const configurationHash = hash(records(configuration));
    if (!checked.rule) return { configuration, configurationHash, checked, needsDecision: false, approvedById: null };
    const latest = await tx.quotationApproval.findFirst({ where: { revisionId: row.id, action: 'SUBMITTED' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
    const direct = await tx.quotationApproval.findFirst({ where: { revisionId: row.id, action: 'APPROVED',
      coverageKey: checked.coverageKey }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
    const requests = await tx.quotationSelectionRequest.findMany({ where: { revisionId: row.id, coverageKey: checked.coverageKey,
      state: 'APPROVED' }, orderBy: [{ decidedAt: 'desc' }, { id: 'desc' }] });
    const candidates = [
      ...(direct ? [{ actor: direct.actorId, submitter: latest?.actorId }] : []),
      ...requests.map(item => ({ actor: item.decidedById, submitter: item.submittedById })),
    ];
    for (const candidate of candidates) {
      const excluded = [quote.createdById, row.preparedById, candidate.submitter, actorId]
        .filter((value): value is string => Boolean(value));
      if (candidate.actor && (await this.policy.eligible(tx, quote, checked.rule, excluded)).includes(candidate.actor))
        return { configuration, configurationHash, checked, needsDecision: false, approvedById: candidate.actor };
    }
    const latestRequest = await tx.quotationSelectionRequest.findFirst({ where: { revisionId: row.id, coverageKey: checked.coverageKey,
      state: { in: ['PENDING', 'REJECTED'] } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
    return { configuration, configurationHash, checked, needsDecision: true, approvedById: null, requestState: latestRequest?.state };
  }

  review(actor: Actor, quoteKey: string) {
    return this.txs.db.$transaction(async tx => {
      const quote = await this.access.row(tx, actor, idText(quoteKey), p.responses);
      const [requests, responses] = await Promise.all([tx.quotationSelectionRequest.findMany({
        where: { revision: { quotationId: quote.id } }, orderBy: { createdAt: 'desc' }, take: 100 }),
        tx.customerResponse.findMany({ where: { revision: { quotationId: quote.id } }, orderBy: { createdAt: 'desc' }, take: 100,
          select: { id: true, action: true, name: true, message: true, actorId: true, createdAt: true,
            revision: { select: { revision: true } } } })]);
      return { requests: requests.map(({ id, selection, configuration, state, decidedAt, decisionReason, revisionId, createdAt }) =>
        ({ id, selection, configuration, state, decidedAt, decisionReason, revisionId, createdAt })), responses };
    });
  }

  decide(actor: Actor, quoteKey: string, requestId: string, input: unknown) {
    const body = object(input, ['decision', 'reason']);
    const decision = choice(body.decision, ['APPROVED', 'REJECTED'], 'approval decision');
    const reason = decision === 'REJECTED' ? requiredText(body.reason, 'decision reason', 500) : null;
    return this.txs.write(async tx => {
      const quote = await this.access.row(tx, actor, idText(quoteKey), quotationPermissions.decide, true);
      await this.access.require(tx, actor, p.responses, quote);
      const row = await tx.quotationSelectionRequest.findFirst({ where: { id: idText(requestId), revision: { quotationId: quote.id } },
        include: { revision: { include: { document: { select: { sha256: true } } } } } });
      if (!row?.revision.document?.sha256) throw new NotFoundException('Customer selection request not found.');
      if (row.state !== 'PENDING' || !['ISSUED', 'SENT'].includes(row.revision.status) ||
          await tx.quotationAcceptance.findUnique({ where: { quotationId: quote.id }, select: { id: true } }))
        throw new ConflictException('The selection request is no longer pending.');
      if (await tx.customerResponse.findFirst({ where: { revisionId: row.revisionId, action: 'REJECTED' }, select: { id: true } }))
        throw new ConflictException('This quotation revision was rejected.');
      openValidity(row.revision);
      await this.settings.lockInstallation(tx);
      const selection = list(row.selection).map(string);
      const evaluated = await this.evaluate(tx, quote, row.revision, selection, row.revision.document.sha256);
      if (!evaluated.checked.rule || evaluated.checked.coverageKey !== row.coverageKey)
        throw new ConflictException('Approval rules changed. The customer must submit the selection again.');
      const excluded = [quote.createdById, row.revision.preparedById, row.submittedById].filter((value): value is string => Boolean(value));
      if (!(await this.policy.eligible(tx, quote, evaluated.checked.rule, excluded)).includes(actor.sub))
        throw new ForbiddenException('An eligible independent approver must decide.');
      const result = await tx.quotationSelectionRequest.update({ where: { id: row.id, state: 'PENDING' },
        data: { state: decision, decidedAt: new Date(), decidedById: actor.sub, decisionReason: reason } });
      await tx.auditLog.create({ data: { module: 'quotations', actorUserId: actor.sub, entityType: 'CustomerSelectionRequest',
        entityId: result.id, action: 'STATUS_CHANGE', newValues: { state: decision } } });
      return { state: result.state };
    });
  }
}
