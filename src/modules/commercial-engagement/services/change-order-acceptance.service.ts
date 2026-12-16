import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { ChangeOrderAcceptance, Prisma } from '../../../generated/prisma/client';
import { activeChange, ChangeOrderAccessService } from '../../change-orders/services/change-order-access.service';
import { CommercialMediaService } from '../../commercial-documents/services/commercial-media.service';
import { commercialPermissions as p } from '../../commercial-documents/constants/document-permissions.constants';
import { documentProjection, record } from '../../commercial-documents/utils/document-projection.util';
import { hash } from '../../commercial-documents/services/issued-documents.service';
import { executionAudit } from '../../projects/repositories/execution-audit.repository';
import { terminalProjects } from '../../projects/services/project-access.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { bad, choice, nullableText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { confirmation, records } from '../utils/acceptance-values.util';
import { type Capability, type Document, DocumentLinksService, validUntil } from './document-links.service';

type Source = { actor: Actor; document: string } | { token: unknown };
type ChangeDocument = Omit<Document, 'pdfBytes'>;
const result = (row: ChangeOrderAcceptance) => ({
  status: 'ACCEPTED', reference: row.id, confirmedAt: row.confirmedAt, acceptedHash: row.snapshotHash, channel: row.channel,
});

@Injectable()
export class ChangeOrderAcceptanceService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly links: DocumentLinksService,
    private readonly changes: ChangeOrderAccessService, private readonly media: CommercialMediaService) {}

  preview(source: Source) {
    return this.txs.db.$transaction(async tx => {
      const doc = await this.document(tx, source, 'accept');
      this.active(doc);
      const { content, configurationHash } = this.configuration(doc);
      const view = documentProjection(content, 'CHANGE_ORDER');
      return { configurationHash, selected: { ...view, selectedOptionalKeys: [], payment: view.terms.payment },
        requiresApproval: false };
    });
  }

  accept(source: Source, input: unknown) {
    const values = confirmation(input, 'actor' in source);
    if (values.input.optionalKeys !== undefined && (!Array.isArray(values.input.optionalKeys) || values.input.optionalKeys.length))
      bad('fixed Change Order items');
    return this.txs.write(async tx => {
      const doc = await this.locked(tx, source, 'accept');
      const revision = doc.changeOrderRevision!;
      const { content, configurationHash } = this.configuration(doc);
      const prior = await tx.changeOrderAcceptance.findUnique({ where: { orderId: revision.orderId } });
      const actor = 'actor' in source ? source.actor : null;
      const evidenceIds = (values.input.evidenceIds as string[] | undefined) ?? [];
      const requestHash = hash(records({ key: values.keyHash, revisionId: revision.id, configurationHash: values.configurationHash,
        name: values.customerName, designation: values.designation, actorId: actor?.sub, channel: values.channel, notes: values.notes,
        confirmedAt: actor ? values.confirmedAt.toISOString() : undefined, evidenceIds: [...evidenceIds].sort() }));
      if (prior) {
        if (prior.requestHash === requestHash) return result(prior);
        throw new ConflictException('This Change Order already has a final customer acceptance.');
      }
      this.active(doc);
      if (configurationHash !== values.configurationHash) throw new ConflictException('Review the exact issued agreement again.');
      if (!revision.issuedAt || values.confirmedAt < revision.issuedAt || values.confirmedAt > validUntil(revision.validUntil))
        bad('confirmation timestamp within the issued revision’s validity');
      const evidence = await this.media.evidence(tx, evidenceIds.length ? evidenceIds : undefined, actor?.sub, doc.id);
      const snapshot = { schemaVersion: 1, document: content, totals: record(record(content.totals).selected),
        payment: record(record(content.totals).payment), confirmation: { name: values.customerName,
          designation: values.designation, method: values.channel, identity: actor ? 'REPORTED_BY_EMPLOYEE' : 'CUSTOMER_SELF_REPORTED',
          confirmedAt: values.confirmedAt.toISOString(), documentHash: doc.sha256, configurationHash, evidence, notes: values.notes } };
      const row = await tx.changeOrderAcceptance.create({ data: { orderId: revision.orderId, revisionId: revision.id,
        snapshot: snapshot as Prisma.InputJsonObject, snapshotHash: hash(records(snapshot)), documentHash: doc.sha256!,
        requestHash, channel: values.channel, name: values.customerName, designation: values.designation,
        confirmedAt: values.confirmedAt, recordedById: actor?.sub, notes: values.notes } });
      await tx.changeOrderRevision.update({ where: { id: revision.id }, data: { status: 'ACCEPTED', version: { increment: 1 } } });
      await executionAudit(tx, actor, 'ChangeOrder', revision.orderId, 'UPDATE', {
        action: 'ACCEPT', revision: revision.revision, confirmationId: row.id, snapshotHash: row.snapshotHash, channel: row.channel,
      });
      return result(row);
    });
  }

  respond(source: Source, input: unknown) {
    const body = object(input, ['token', 'action', 'name', 'message']);
    const action = choice(body.action, ['REJECTED', 'REVISION_REQUESTED'], 'customer response');
    const name = requiredText(body.name, 'reported customer name', 150);
    const message = action === 'REVISION_REQUESTED' ? requiredText(body.message, 'requested changes', 2000) :
      nullableText(body.message, 'reason', 2000) ?? null;
    return this.txs.write(async tx => {
      const doc = await this.locked(tx, source, action === 'REJECTED' ? 'reject' : 'request_revision');
      this.active(doc);
      const revision = doc.changeOrderRevision!;
      if (await tx.changeOrderAcceptance.findUnique({ where: { orderId: revision.orderId } }))
        throw new ConflictException('This Change Order has already been accepted.');
      await tx.changeOrderRevision.update({ where: { id: revision.id }, data: { status: action, version: { increment: 1 } } });
      await executionAudit(tx, 'actor' in source ? source.actor : null, 'ChangeOrder', revision.orderId, 'UPDATE',
        { action, revision: revision.revision, documentHash: doc.sha256, name, message });
      return { status: action };
    });
  }

  private async document(tx: Tx, source: Source, capability: Capability) {
    const doc = 'actor' in source ? await this.links.internal(tx, source.actor, source.document, p.accept) :
      (await this.links.publicLink(tx, source.token, capability)).document;
    if (!doc.changeOrderRevision) throw new NotFoundException('This Change Order document is unavailable.');
    this.links.eligible(doc);
    return doc;
  }

  private async locked(tx: Tx, source: Source, capability: Capability) {
    const doc = await this.document(tx, source, capability);
    const row = doc.changeOrderRevision!;
    await this.changes.lock(tx, row.order.projectId, row.orderId);
    const current = await this.document(tx, source, capability);
    const project = await tx.project.findUniqueOrThrow({ where: { id: row.order.projectId }, select: { status: true } });
    if (terminalProjects.includes(project.status) && current.changeOrderRevision?.status !== 'ACCEPTED')
      throw new ConflictException('This Project cannot receive new commercial commitments.');
    return current;
  }

  private active(doc: ChangeDocument) {
    if (!doc.changeOrderRevision || !activeChange(doc.changeOrderRevision))
      throw new ConflictException('This Change Order revision cannot receive further responses.');
  }

  private configuration(doc: ChangeDocument) {
    const content = record(record(doc.snapshot).content);
    const issued = doc.changeOrderRevision?.issuedSnapshot;
    if (!issued || records(issued) !== records(content) || !doc.sha256)
      throw new ConflictException('The immutable issued Change Order requires reconciliation.');
    return { content, configurationHash: hash(records({ revisionId: doc.changeOrderRevisionId, sha256: doc.sha256, content })) };
  }
}
