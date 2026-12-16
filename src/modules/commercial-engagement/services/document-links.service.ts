import { ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Prisma } from '../../../generated/prisma/client';
import { ChangeOrderAccessService } from '../../change-orders/services/change-order-access.service';
import { executionPermissions as change } from '../../projects/constants/execution-permissions.constants';
import { CommercialMediaService } from '../../commercial-documents/services/commercial-media.service';
import { commercialPermissions as p } from '../../commercial-documents/constants/document-permissions.constants';
import { documentProjection, list, record, string } from '../../commercial-documents/utils/document-projection.util';
import { hash, IssuedDocumentsService } from '../../commercial-documents/services/issued-documents.service';
import { ProposalAccessService } from '../../proposals/services/proposal-access.service';
import { QuotationAccessService } from '../../quotations/services/quotation-access.service';
import { day } from '../../quotations/utils/quotation-input.util';
import { quotationPermissions } from '../../quotations/constants/quotation-permissions.constants';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { previewDay } from '../../settings/documents/services/document-numbering.service';
import { bad, choice, dateOnly, idText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';

export const publicCapabilities = ['view', 'download', 'accept', 'reject', 'request_revision'] as const;
export type Capability = typeof publicCapabilities[number];
const context = {
  quotationRevision: { include: { quotation: true } },
  proposalRevision: { include: { proposal: true } },
  changeOrderRevision: { include: { order: { select: { projectId: true } } } },
} satisfies Prisma.CommercialDocumentInclude;
const metadata = { id: true, capabilities: true, expiresAt: true, createdAt: true, revokedAt: true } as const;
export type Document = Prisma.CommercialDocumentGetPayload<{ include: typeof context }>;
const unavailable = () => new NotFoundException('This document link is unavailable.');

export function publicOrigin() {
  try {
    const origin = new URL(process.env.SLASH_PUBLIC_DOCUMENT_ORIGIN ?? '');
    if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash ||
      (origin.protocol !== 'https:' && (origin.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname))))
      throw new Error('Invalid public origin');
    return origin.origin;
  } catch { throw new ServiceUnavailableException('The public document origin is unavailable.'); }
}

export function validUntil(date: Date) { return new Date(day(date) + 'T23:59:59.999+05:30'); }

@Injectable()
export class DocumentLinksService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly quotations: QuotationAccessService,
    private readonly proposals: ProposalAccessService, private readonly docs: IssuedDocumentsService, private readonly media: CommercialMediaService,
    private readonly changes: ChangeOrderAccessService) {}

  async internal(tx: Tx, actor: Actor, id: string, permission: string, lock = false) {
    const doc = await tx.commercialDocument.findUnique({ where: { id: idText(id) }, include: context, omit: { pdfBytes: true } });
    if (!doc) throw new NotFoundException('Document not found.');
    if (doc.quotationRevision) {
      const quote = await this.quotations.row(tx, actor, doc.quotationRevision.quotationId, permission, lock);
      if (!doc.quotationRevision.current) await this.quotations.require(tx, actor, quotationPermissions.history, quote);
    } else if (doc.proposalRevision) {
      await this.proposals.row(tx, actor, doc.proposalRevision.proposalId, permission, lock);
    } else if (doc.changeOrderRevision) {
      const changePermission = permission === p.accept ? change.changeAccept : permission === p.links || permission === p.share ?
        change.changeShare : change.changeView;
      await this.changes.row(tx, actor, doc.changeOrderRevision.orderId, changePermission, lock);
    } else throw new NotFoundException('Document not found.');
    if (lock) return tx.commercialDocument.findUniqueOrThrow({ where: { id: doc.id }, include: context, omit: { pdfBytes: true } });
    return doc;
  }

  eligible(doc: Omit<Document, 'pdfBytes'>, now = new Date()) {
    const row = doc.quotationRevision ?? doc.proposalRevision ?? doc.changeOrderRevision;
    const statuses = doc.changeOrderRevision ? ['ISSUED', 'SENT', 'ACCEPTED', 'REJECTED', 'REVISION_REQUESTED'] : ['ISSUED', 'SENT'];
    if (!row || !statuses.includes(row.status) || (doc.changeOrderRevision && !doc.changeOrderRevision.current) || doc.state !== 'READY' || !doc.sha256 ||
        day(row.validUntil) < previewDay(undefined) || validUntil(row.validUntil) < now) throw unavailable();
    return row;
  }

  async publicLink(tx: Tx, raw: unknown, capability: Capability) {
    const token = requiredText(raw, 'document link', 43, /^[A-Za-z0-9_-]{43}$/);
    const link = await tx.commercialLink.findUnique({ where: { tokenHash: hash(token) },
      include: { document: { include: context, omit: { pdfBytes: true } } } });
    if (!link || link.revokedAt || link.expiresAt <= new Date() || !list(link.capabilities).includes(capability))
      throw unavailable();
    this.eligible(link.document);
    return link;
  }

  async audit(tx: Tx, actor: Actor, id: string, operation: string) {
    await tx.auditLog.create({ data: { module: 'commercial_documents', action: 'UPDATE', entityType: 'CommercialLink',
      entityId: id, actorUserId: actor.sub, newValues: { operation } } });
  }

  async createIn(tx: Tx, actor: Actor, doc: Omit<Document, 'pdfBytes'>, caps: Capability[], expiresAt?: string) {
    const revision = this.eligible(doc), latest = validUntil(revision.validUntil);
    if (expiresAt) dateOnly(expiresAt.slice(0, 10), 'expiry date');
    const date = expiresAt ? new Date(expiresAt) : latest;
    if (!Number.isFinite(date.getTime()) || date > latest || date <= new Date()) bad('link expiration');
    if (!caps.includes('view') || new Set(caps).size !== caps.length ||
        (doc.documentType === 'PROPOSAL' && caps.some(cap => cap !== 'view' && cap !== 'download'))) bad('document capabilities');
    if (doc.quotationRevisionId && caps.some(cap => cap === 'accept' || cap === 'reject' || cap === 'request_revision') &&
        (await tx.quotationAcceptance.findUnique({ where: { revisionId: doc.quotationRevisionId }, select: { id: true } }) ||
         await tx.customerResponse.findFirst({ where: { revisionId: doc.quotationRevisionId, action: 'REJECTED' }, select: { id: true } })))
      throw new ConflictException('This quotation revision has a final customer response.');
    if (doc.changeOrderRevision && ['ACCEPTED', 'REJECTED', 'REVISION_REQUESTED'].includes(doc.changeOrderRevision.status) &&
        caps.some(cap => cap !== 'view' && cap !== 'download'))
      throw new ConflictException('This Change Order revision already has a customer response.');
    const origin = publicOrigin(), token = randomBytes(32).toString('base64url');
    const link = await tx.commercialLink.create({ data: { documentId: doc.id, tokenHash: hash(token),
      capabilities: caps, expiresAt: date, createdById: actor.sub }, select: metadata });
    await this.audit(tx, actor, link.id, 'CREATED');
    return { ...link, url: origin + '/public/documents#' + token };
  }

  create(actor: Actor, documentId: string, input: unknown) {
    const body = object(input, ['capabilities', 'expiresAt', 'replaceId']);
    const caps = list(body.capabilities).map(cap => choice(cap, publicCapabilities, 'link capability'));
    const end = body.expiresAt === undefined ? undefined : requiredText(body.expiresAt, 'expiration', 35,
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2})$/);
    return this.txs.write(async tx => {
      const doc = await this.internal(tx, actor, documentId, p.links, true);
      if (caps.includes('download')) await this.internal(tx, actor, doc.id, p.download);
      if (body.replaceId !== undefined) await this.revokeIn(tx, actor, doc.id, idText(body.replaceId));
      return this.createIn(tx, actor, doc, caps, end);
    });
  }

  history(actor: Actor, id: string) {
    return this.txs.db.$transaction(async tx => {
      await this.internal(tx, actor, id, p.links);
      return tx.commercialLink.findMany({ where: { documentId: id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: metadata, take: 100 });
    });
  }

  revoke(actor: Actor, doc: string, link: string) {
    return this.txs.write(async tx => {
      await this.internal(tx, actor, doc, p.links, true);
      return this.revokeIn(tx, actor, doc, idText(link));
    });
  }

  private async revokeIn(tx: Tx, actor: Actor, documentId: string, id: string) {
    const updated = await tx.commercialLink.updateMany({ where: { id, documentId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!updated.count) throw new ConflictException('The link was already revoked or could not be found.');
    await this.audit(tx, actor, id, 'REVOKED');
    return { revoked: true };
  }

  view(token: unknown) {
    return this.txs.db.$transaction(async tx => {
      const { document: doc, capabilities } = await this.publicLink(tx, token, 'view');
      const snapshot = record(doc.snapshot), type = doc.changeOrderRevision ? 'CHANGE_ORDER' : doc.proposalRevision ? 'PROPOSAL' : 'QUOTATION';
      const revisionId = doc.quotationRevisionId;
      const acceptance = revisionId ? await tx.quotationAcceptance.findUnique({ where: { revisionId }, select: { confirmedAt: true } }) : null;
      const response = revisionId ? await tx.customerResponse.findFirst({ where: { revisionId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { action: true } }) : null;
      const sent = await tx.commercialCommunication.findFirst({ where: { documentId: doc.id, state: 'SMTP_ACCEPTED' }, select: { id: true } });
      const changeAcceptance = doc.changeOrderRevisionId ? await tx.changeOrderAcceptance.findUnique({
        where: { revisionId: doc.changeOrderRevisionId }, select: { confirmedAt: true },
      }) : null;
      const status = doc.changeOrderRevision?.status ?? (acceptance ? 'ACCEPTED' : response?.action ?? (sent ? 'SENT' : 'ISSUED'));
      const logo = string(snapshot.logo);
      const attachments = type === 'PROPOSAL' && list(capabilities).includes('download') ? list(record(snapshot.content).attachments)
        .map(record).map(row => ({ id: string(row.id), name: string(record(row.media).originalName) })) : [];
      return { document: { ...documentProjection(snapshot.content, type), attachments }, status,
        logo: /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo) ? logo : null,
        capabilities: status === 'ACCEPTED' || status === 'REJECTED' || type === 'CHANGE_ORDER' && status === 'REVISION_REQUESTED' ? list(capabilities).filter(cap => cap === 'view' || cap === 'download') : capabilities,
        confirmedAt: acceptance?.confirmedAt ?? changeAcceptance?.confirmedAt ?? null };
    }, { isolationLevel: 'RepeatableRead' });
  }

  attachment(token: unknown, identifier: unknown) {
    return this.txs.db.$transaction(async tx => {
      const { document } = await this.publicLink(tx, token, 'download');
      if (!document.proposalRevisionId) throw unavailable();
      const id = idText(identifier);
      const frozen = list(record(record(document.snapshot).content).attachments).map(record).find(row => row.id === id);
      const expected = string(record(frozen?.media).checksumSha256);
      if (!expected) throw unavailable();
      const row = await tx.commercialAttachment.findFirst({ where: { id, proposalRevisionId: document.proposalRevisionId },
        include: { media: true } });
      if (!row) throw unavailable();
      return this.media.download(row.media, expected);
    }, { isolationLevel: 'RepeatableRead' });
  }

  download(token: unknown) {
    return this.txs.db.$transaction(async tx => {
      const { documentId } = await this.publicLink(tx, token, 'download');
      return this.docs.file(await tx.commercialDocument.findUniqueOrThrow({ where: { id: documentId },
        select: { state: true, pdfBytes: true, sha256: true, snapshot: true } }));
    }, { isolationLevel: 'RepeatableRead' });
  }
}
