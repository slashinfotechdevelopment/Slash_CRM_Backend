import { IssuedDocumentsService } from '../../commercial-documents/services/issued-documents.service';
import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma, type Quotation, type QuotationRevision } from '../../../generated/prisma/client';
import { DocumentNumberingService, previewDay } from '../../settings/documents/services/document-numbering.service';
import { integer, object, requiredText } from '../../settings/utils/settings-input.util';
import { SettingsStoreService, type Tx } from '../../settings/services/settings-store.service';
import { type Actor, QuotationAccessService } from './quotation-access.service';
import { QuotationApprovalPolicyService } from './quotation-approval-policy.service';
import { termsOf } from './quotation-draft.service';
import { editable, revisionAt, version } from './quotation-drafts.service';
import { recordQuotation } from '../repositories/quotation-history.repository';
import { day, id } from '../utils/quotation-input.util';
import { quotationPermissions as p } from '../constants/quotation-permissions.constants';
import { effectiveQuotationStatus, openValidity, QuotationSnapshotService } from './quotation-snapshot.service';
import { QuotationTransactionsService } from './quotation-transactions.service';

export const transitions = ['submit', 'approve', 'reject', 'issue', 'revise', 'expire', 'cancel'] as const;
export type Transition = typeof transitions[number];
export const transitionPermission: Record<Transition, string> = {
  submit: p.submit, approve: p.decide, reject: p.decide, issue: p.issue, revise: p.revise, expire: p.cancel, cancel: p.cancel,
};
type Revision = Awaited<ReturnType<typeof revisionAt>>;

@Injectable()
export class QuotationLifecycleService {
  constructor(private readonly transactions: QuotationTransactionsService, private readonly access: QuotationAccessService,
    private readonly policy: QuotationApprovalPolicyService, private readonly settings: SettingsStoreService,
    private readonly numbering: DocumentNumberingService, private readonly snapshots: QuotationSnapshotService, private readonly documents: IssuedDocumentsService) {}

  run(actor: Actor, identifier: string, action: Transition, raw: unknown) {
    const body = object(raw, action === 'cancel' || action === 'reject' ? ['version', 'revision', 'reason'] :
      action === 'issue' ? ['version', 'revision', 'templateId'] : ['version', 'revision']);
    const number = integer(body.revision, 'revision number', 1, 2147483646);
    return this.transactions.write(async tx => {
      const quote = await this.access.row(tx, actor, id(identifier), transitionPermission[action], true);
      const row = await revisionAt(tx, quote.id, number);
      if (action === 'issue' && row.issuedAt) {
        const doc = await tx.commercialDocument.findUnique({ where: { quotationRevisionId: row.id }, select: { id: true } });
        return { ...this.result(quote, row), idempotent: true, documentId: doc?.id };
      }
      if (await tx.quotationAcceptance.findUnique({ where: { quotationId: quote.id }, select: { id: true } }))
        throw new ConflictException('Accepted quotations retain their issued commercial obligations.');
      version(body.version, row.version);
      if (action !== 'cancel' && action !== 'expire' && !row.current)
        throw new ConflictException('This operation requires the current revision.');
      if (!row.current) await this.access.require(tx, actor, p.history, quote);
      if (action === 'revise') return this.revise(tx, actor, quote, row);
      if (action === 'cancel' || action === 'expire') {
        const reason = action === 'cancel' ? requiredText(body.reason, 'cancellation reason', 500) : undefined;
        if (action === 'expire' && (row.status !== 'ISSUED' || day(row.validUntil) >= previewDay(undefined)))
          throw new ConflictException('Only an issued quotation past its validity date can expire.');
        if (action === 'cancel' && ![...editable, 'ISSUED'].some(status => status === effectiveQuotationStatus(row)))
          throw new ConflictException('This quotation revision is already closed.');
        return this.changed(tx, actor, quote, row, action === 'expire' ? 'EXPIRED' : 'CANCELLED', action.toUpperCase(), reason);
      }
      await this.settings.lockInstallation(tx);
      openValidity(row);
      if (day(row.quotationDate) > previewDay(undefined)) throw new ConflictException('This quotation is dated in the future.');
      const coverage = await this.policy.coverage(tx, quote, row, row.items, termsOf(row).overallDiscount);
      if (!coverage.totals.selected.items.length) throw new ConflictException('Add a required item or explicitly select an optional item.');
      const submission = await tx.quotationApproval.findFirst({ where: { revisionId: row.id, action: 'SUBMITTED' },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
      const excluded = [quote.createdById, row.preparedById, ...(submission ? [submission.actorId] : [])];
      if (action === 'submit') {
        if (!editable.some(status => status === row.status)) throw new ConflictException('This quotation cannot be submitted.');
        if (!coverage.rule) {
          if (row.status === 'DRAFT') return { ...this.result(quote, row), approvalRequired: false };
          return this.changed(tx, actor, quote, row, 'DRAFT', 'RULE_NO_LONGER_MATCHES');
        }
        await this.policy.requireEligible(tx, quote, coverage.rule, [quote.createdById, row.preparedById, actor.sub]);
        await tx.quotationApproval.create({ data: {
          revisionId: row.id, ruleId: coverage.rule.id, action: 'SUBMITTED', actorId: actor.sub,
          commercialVersion: row.commercialVersion, coverageKey: coverage.coverageKey, snapshot: coverage.metadata,
        } });
        return this.changed(tx, actor, quote, row, 'PENDING_APPROVAL', 'APPROVAL_SUBMITTED');
      }
      if (action === 'approve' || action === 'reject') {
        if (row.status !== 'PENDING_APPROVAL' || !coverage.rule || submission?.coverageKey !== coverage.coverageKey)
          throw new ConflictException('The quotation approval is stale. Submit it again.');
        const eligible = await this.policy.requireEligible(tx, quote, coverage.rule, excluded);
        if (!eligible.includes(actor.sub)) throw new ForbiddenException('An eligible independent approver must make this decision.');
        const reason = action === 'reject' ? requiredText(body.reason, 'rejection reason', 500) : undefined;
        await tx.quotationApproval.create({ data: {
          revisionId: row.id, ruleId: coverage.rule.id, action: action === 'approve' ? 'APPROVED' : 'REJECTED',
          actorId: actor.sub, commercialVersion: row.commercialVersion, coverageKey: coverage.coverageKey,
          snapshot: coverage.metadata, reason,
        } });
        return this.changed(tx, actor, quote, row, action === 'approve' ? 'APPROVED' : 'APPROVAL_REJECTED',
          action === 'approve' ? 'APPROVAL_GRANTED' : 'APPROVAL_REJECTED', reason);
      }
      if (row.status !== 'DRAFT' && row.status !== 'APPROVED')
        throw new ConflictException('The quotation needs an issuable draft or a current approval.');
      if (coverage.rule) {
        const decision = await tx.quotationApproval.findFirst({ where: { revisionId: row.id, action: 'APPROVED',
          coverageKey: coverage.coverageKey }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
        const eligible = await this.policy.requireEligible(tx, quote, coverage.rule, excluded);
        if (row.status !== 'APPROVED' || !decision || !eligible.includes(decision.actorId))
          throw new ConflictException('A current approval from an eligible approver is required before issuance.');
      }
      return this.issue(tx, actor, quote, row, body.templateId);
    }).then(async result => {
      if (!('documentId' in result) || !result.documentId) return result;
      return { ...result, document: await this.documents.render(result.documentId) };
    });
  }

  private async issue(tx: Tx, actor: Actor, quote: Quotation, row: Revision, templateId?: unknown) {
    const snapshot = await this.snapshots.capture(tx, actor, quote, row);
    const now = new Date();
    const number = quote.number ?? (await this.numbering.allocate(tx, 'QUOTATION', 'quotation-' + quote.id, now)).number;
    const previous = await tx.quotationRevision.findFirst({ where: { quotationId: quote.id, status: 'ISSUED', id: { not: row.id } } });
    if (previous) {
      const replaced = await tx.quotationRevision.update({ where: { id: previous.id },
        data: { status: 'SUPERSEDED', current: false, version: { increment: 1 }, updatedById: actor.sub } });
      await recordQuotation(tx, actor, { quoteId: quote.id, revisionId: previous.id, action: 'SUPERSEDED', audit: 'STATUS_CHANGE',
        previous: 'ISSUED', next: 'SUPERSEDED', version: replaced.version });
    }
    const issuedSnapshot = { ...snapshot, number, revisionLabel: this.label(row.revision), issuedAt: now.toISOString() };
    const issued = await tx.quotationRevision.update({ where: { id: row.id }, data: {
      status: 'ISSUED', issuedAt: now, version: { increment: 1 }, updatedById: actor.sub,
      issuedSnapshot,
    } });
    const saved = await tx.quotation.update({ where: { id: quote.id }, data: { number } });
    await recordQuotation(tx, actor, { quoteId: quote.id, revisionId: row.id, action: 'ISSUED', audit: 'STATUS_CHANGE',
      previous: row.status, next: 'ISSUED', version: issued.version });
    const doc = await this.documents.queue(tx, 'QUOTATION', row.id, issuedSnapshot, templateId);
    return { ...this.result(saved, issued), documentId: doc.id };
  }

  private async revise(tx: Tx, actor: Actor, quote: Quotation, row: Revision) {
    if (editable.some(status => status === row.status)) throw new ConflictException('Finish or cancel the existing draft revision first.');
    const prior = row.issuedAt ? row : await tx.quotationRevision.findFirst({
      where: { quotationId: quote.id, issuedAt: { not: null } }, orderBy: { revision: 'desc' },
      include: { items: { orderBy: [{ sortOrder: 'asc' }, { key: 'asc' }] } },
    });
    if (!prior) throw new ConflictException('An issued quotation is required before creating another revision.');
    const { subject, currency, quotationDate, validUntil, contactId, addressId, preparedById, internalNotes, grandTotal, terms, totals } = prior;
    await tx.quotationRevision.update({ where: { id: row.id }, data: { current: false, version: { increment: 1 } } });
    const next = await tx.quotationRevision.create({ data: {
      quotationId: quote.id, revision: row.revision + 1, subject, currency, quotationDate, validUntil,
      contactId, addressId, preparedById, internalNotes, grandTotal,
      terms: terms as Prisma.InputJsonValue, totals: totals as Prisma.InputJsonValue, updatedById: actor.sub,
    } });
    await tx.quotationItem.createMany({ data: prior.items.map(({ id: _id, revisionId: _revisionId, sourceSnapshot, input, taxSnapshot, ...item }) => ({
      ...item, revisionId: next.id, input: input as Prisma.InputJsonValue, taxSnapshot: taxSnapshot as Prisma.InputJsonValue,
      sourceSnapshot: sourceSnapshot === null ? Prisma.DbNull : sourceSnapshot as Prisma.InputJsonValue,
    })) });
    const costs = await tx.quotationCost.findMany({ where: { revisionId: prior.id, retiredAt: null } });
    await tx.quotationCost.createMany({ data: costs.map(({ itemKey, category, description, quantity, unitCost }) =>
      ({ revisionId: next.id, itemKey, category, description, quantity, unitCost, createdById: actor.sub })) });
    await recordQuotation(tx, actor, { quoteId: quote.id, revisionId: next.id, action: 'REVISION_CREATED',
      audit: 'CREATE', next: 'DRAFT', version: next.version });
    return this.result(quote, next);
  }

  private async changed(tx: Tx, actor: Actor, quote: Quotation, row: Revision, status: QuotationRevision['status'], action: string, reason?: string) {
    const next = await tx.quotationRevision.update({ where: { id: row.id },
      data: { status, version: { increment: 1 }, updatedById: actor.sub } });
    await recordQuotation(tx, actor, { quoteId: quote.id, revisionId: row.id, action, audit: 'STATUS_CHANGE',
      previous: row.status, next: status, version: next.version, reason });
    return this.result(quote, next);
  }

  private label(revision: number) { return 'R' + String(revision).padStart(2, '0'); }

  private result(quote: Quotation, row: QuotationRevision) {
    return { id: quote.id, number: quote.number, revision: row.revision, revisionLabel: this.label(row.revision),
      version: row.version, status: effectiveQuotationStatus(row), issuedAt: row.issuedAt };
  }
}
