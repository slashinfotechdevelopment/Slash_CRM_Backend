import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DealAccessService } from '../../deals/services/deal-access.service';
import { CommercialMediaService } from '../../commercial-documents/services/commercial-media.service';
import { commercialPermissions as p } from '../../commercial-documents/constants/document-permissions.constants';
import { hash } from '../../commercial-documents/services/issued-documents.service';
import type { QuotationAcceptance } from '../../../generated/prisma/client';
import { record } from '../../commercial-documents/utils/document-projection.util';
import { QuotationAccessService } from '../../quotations/services/quotation-access.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { bad, choice, idText, nullableText, object, requiredText } from '../../settings/utils/settings-input.util';
import { type Actor, SettingsStoreService, type Tx } from '../../settings/services/settings-store.service';
import { confirmation, records } from '../utils/acceptance-values.util';
import { type Capability, DocumentLinksService, validUntil } from './document-links.service';
import { optionalKeys, SelectionApprovalService } from './selection-approval.service';

const response = (value: QuotationAcceptance) => ({ status: 'ACCEPTED', reference: value.id,
  confirmedAt: value.confirmedAt, acceptedHash: value.acceptedHash });
type Access = { actor: Actor; document: string } | { token: unknown };
type Evaluated = Awaited<ReturnType<SelectionApprovalService['evaluate']>>;
const consent = (state: Evaluated) => hash(records([state.configurationHash, state.approvedById]));

@Injectable()
export class QuotationAcceptanceService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly links: DocumentLinksService, private readonly access: QuotationAccessService,
    private readonly settings: SettingsStoreService, private readonly selection: SelectionApprovalService, private readonly media: CommercialMediaService, private readonly deals: DealAccessService) {}

  private async lookup(tx: Tx, source: Access, capability: Capability, permission: string, lock: boolean) {
    let link = 'token' in source ? await this.links.publicLink(tx, source.token, capability) : null;
    let document = 'actor' in source ? await this.links.internal(tx, source.actor, source.document, permission) : link!.document;
    if (!document.quotationRevision) throw new NotFoundException('Issued quotation is unavailable.');
    const parent = document.quotationRevision.quotation;
    if (lock) {
      await tx.$queryRaw`SELECT id FROM quotations WHERE id = ${parent.id} FOR UPDATE`;
      if (parent.dealId) await tx.$queryRaw`SELECT id FROM deals WHERE id = ${parent.dealId} FOR UPDATE`;
      if ('token' in source) {
        link = await this.links.publicLink(tx, source.token, capability);
        document = link.document;
      } else document = await this.links.internal(tx, source.actor, source.document, permission);
    }
    this.links.eligible(document);
    const revision = document.quotationRevision;
    if (!revision || !document.sha256) throw new NotFoundException('Issued quotation is unavailable.');
    return { quote: revision.quotation, row: revision, link, document, documentHash: document.sha256 };
  }

  private async assertOpen(tx: Tx, revisionId: string) {
    if (await tx.customerResponse.findFirst({ where: { revisionId, action: 'REJECTED' }, select: { id: true } }))
      throw new ConflictException('This quotation revision was rejected.');
  }

  preview(source: Access, input: unknown) {
    const body = object(input, ['token', 'optionalKeys']);
    const keys = optionalKeys(body.optionalKeys);
    return this.txs.db.$transaction(async tx => {
      const { quote, row, documentHash } = await this.lookup(tx, source, 'accept', p.accept, false);
      await this.assertOpen(tx, row.id);
      if (await tx.quotationAcceptance.findUnique({ where: { quotationId: quote.id }, select: { id: true } }))
        throw new ConflictException('This quotation has already been accepted.');
      const state = await this.selection.evaluate(tx, quote, row, keys, documentHash, 'actor' in source ? source.actor.sub : undefined);
      return { selected: state.configuration, configurationHash: consent(state),
        requiresApproval: state.needsDecision, requestState: state.requestState };
    }, { isolationLevel: 'RepeatableRead' });
  }

  accept(source: Access, input: unknown) {
    const manual = 'actor' in source, actor = manual ? source.actor : null;
    const values = confirmation(input, manual);
    const keys = optionalKeys(values.input.optionalKeys);
    return this.txs.write(async tx => {
      const { quote, row, link, document, documentHash } = await this.lookup(tx, source, 'accept', p.accept, true);
      const existing = await tx.quotationAcceptance.findUnique({ where: { quotationId: quote.id } });
      const basis = { key: values.keyHash, configuration: values.configurationHash,
        name: values.customerName, designation: values.designation, channel: values.channel,
        confirmedAt: manual ? values.confirmedAt.toISOString() : null, notes: values.notes, actor: actor?.sub ?? null,
        linkId: link?.id ?? null, keys, evidenceIds: values.input.evidenceIds ?? [] };
      const idempotencyKey = hash(records(basis));
      if (existing) {
        if (existing.revisionId === row.id && existing.idempotencyKey === idempotencyKey) return response(existing);
        throw new ConflictException('This quotation already has a primary acceptance.');
      }
      if (quote.dealId && !await tx.deal.findFirst({ where: { id: quote.dealId, deletedAt: null, status: { not: 'CANCELLED' } }, select: { id: true } }))
        throw new ConflictException('The related Deal is no longer eligible for acceptance.');
      if (quote.dealId && await tx.quotationAcceptance.findUnique({ where: { dealId: quote.dealId }, select: { id: true } }))
        throw new ConflictException('The Deal already has a primary accepted quotation.');
      if (manual && (!row.issuedAt || values.confirmedAt < row.issuedAt || values.confirmedAt > validUntil(row.validUntil)))
        bad('reported confirmation date');
      await this.assertOpen(tx, row.id);
      await this.settings.lockInstallation(tx);
      const state = await this.selection.evaluate(tx, quote, row, keys, documentHash, actor?.sub);
      if (consent(state) !== values.configurationHash) throw new ConflictException('Review the current configuration and confirm it again.');
      if (state.needsDecision && state.checked.rule) {
        const submittedById = actor?.sub ?? null;
        const existingRequest = await tx.quotationSelectionRequest.findFirst({
          where: { revisionId: row.id, linkId: link?.id ?? null, submittedById, coverageKey: state.checked.coverageKey,
            state: { in: ['PENDING', 'REJECTED'] } }, orderBy: { createdAt: 'desc' } });
        if (existingRequest) return { status: existingRequest.state === 'REJECTED' ? 'SELECTION_REJECTED' : 'PENDING_APPROVAL' };
        const req = await tx.quotationSelectionRequest.create({ data: { revisionId: row.id, linkId: link?.id,
          requestKey: idempotencyKey, coverageKey: state.checked.coverageKey, selection: keys, configuration: state.configuration,
          rule: state.checked.metadata.rule!, submittedById } });
        await this.audit(tx, actor, 'CustomerSelectionRequest', req.id, { state: 'PENDING' });
        return { status: 'PENDING_APPROVAL' };
      }
      const evidence = await this.media.evidence(tx, values.input.evidenceIds, actor?.sub, document.id);
      const acceptedSnapshot = { evidence, configuration: state.configuration, approval: state.checked.rule ?
        { coverageKey: state.checked.coverageKey, rule: state.checked.metadata.rule, decidedById: state.approvedById } : null };
      const acceptance = await tx.quotationAcceptance.create({ data: { quotationId: quote.id, revisionId: row.id, dealId: quote.dealId,
        documentId: document.id, idempotencyKey, acceptedSnapshot, acceptedHash: hash(records(acceptedSnapshot)), documentHash,
        termsHash: hash(records(record(row.issuedSnapshot).terms)), customerName: values.customerName, designation: values.designation,
        channel: values.channel, confirmedAt: values.confirmedAt, actorId: actor?.sub, notes: values.notes } });
      if (evidence.length) await tx.commercialAttachment.createMany({
        data: evidence.map(media => ({ mediaId: media.id, acceptanceId: acceptance.id })) });
      await this.audit(tx, actor, 'QuotationAcceptance', acceptance.id, { action: 'ACCEPTED', channel: values.channel, revision: row.revision });
      return response(acceptance);
    });
  }

  respond(source: Access, input: unknown) {
    const body = object(input, ['token', 'action', 'name', 'message']);
    const action = choice(body.action, ['REJECTED', 'REVISION_REQUESTED'], 'customer response');
    const name = requiredText(body.name, 'customer name', 150);
    const message = action === 'REVISION_REQUESTED' ? requiredText(body.message, 'revision request', 2000) :
      nullableText(body.message, 'rejection reason', 2000) ?? null;
    const actor = 'actor' in source ? source.actor : null;
    return this.txs.write(async tx => {
      const { row, quote, link } = await this.lookup(tx, source, action === 'REJECTED' ? 'reject' : 'request_revision', p.responses, true);
      await this.assertOpen(tx, row.id);
      if (await tx.quotationAcceptance.findUnique({ where: { quotationId: quote.id }, select: { id: true } }))
        throw new ConflictException('An accepted quotation cannot receive this response.');
      const saved = await tx.customerResponse.create({ data: { revisionId: row.id, linkId: link?.id, action, name, message, actorId: actor?.sub } });
      await this.audit(tx, actor, 'CustomerResponse', saved.id, { state: action, revision: row.revision });
      return { status: action };
    });
  }

  history(actor: Actor, quote: string) {
    return this.txs.db.$transaction(async tx => {
      await this.access.row(tx, actor, idText(quote), p.acceptance);
      return tx.quotationAcceptance.findUnique({ where: { quotationId: quote }, omit: { idempotencyKey: true } });
    });
  }

  deal(actor: Actor, dealId: string) {
    return this.txs.db.$transaction(async tx => {
      const deal = await this.deals.row(tx, actor, idText(dealId));
      const row = await tx.quotationAcceptance.findUnique({ where: { dealId: deal.id },
        select: { quotationId: true, confirmedAt: true, acceptedHash: true, quotation: { select: { number: true } },
          revision: { select: { revision: true } } } });
      if (row) await this.access.row(tx, actor, row.quotationId, p.acceptance);
      return row;
    });
  }

  private audit(tx: Tx, actor: Actor | null, kind: string, id: string, newValues: Record<string, string | number>) {
    return tx.auditLog.create({ data: { module: 'quotations', actorUserId: actor?.sub, entityType: kind,
      entityId: id, action: 'CREATE', newValues } });
  }
}
