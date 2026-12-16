import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Prisma, Proposal, ProposalRevision } from '../../../generated/prisma/client';
import { commercialPermissions as p } from '../../commercial-documents/constants/document-permissions.constants';
import { DocumentTemplatesService } from '../../commercial-documents/services/document-templates.service';
import { documentStatus, IssuedDocumentsService } from '../../commercial-documents/services/issued-documents.service';
import { day, optionalId } from '../../quotations/utils/quotation-input.util';
import { QuotationSourcesService } from '../../quotations/services/quotation-sources.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { DocumentNumberingService, previewDay } from '../../settings/documents/services/document-numbering.service';
import { bad, checkVersion, choice, dateOnly, idText, integer, object, pageNumbers, requiredText } from '../../settings/utils/settings-input.util';
import { type Actor, SettingsStoreService, type Tx } from '../../settings/services/settings-store.service';
import { ProposalAccessService } from './proposal-access.service';
import { proposalContent } from '../utils/proposal-content.util';
import { ProposalSnapshotsService } from './proposal-snapshots.service';

const editable = ['subject', 'content', 'preset', 'proposalDate', 'validUntil', 'preparedById', 'contactId', 'templateId'];
const states = ['DRAFT', 'ISSUED', 'SENT', 'EXPIRED', 'SUPERSEDED', 'CANCELLED'] as const;
const commands = ['issue', 'revise', 'expire', 'cancel'] as const;
const label = (revision: number) => 'R' + String(revision).padStart(2, '0');
const result = (row: ProposalRevision) => ({ id: row.id, revision: row.revision, revisionLabel: label(row.revision),
  version: row.version, status: ['ISSUED', 'SENT'].includes(row.status) && day(row.validUntil) < previewDay(undefined) ?
    'EXPIRED' : row.status, issuedAt: row.issuedAt });

@Injectable()
export class ProposalsService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: ProposalAccessService, private readonly sources: QuotationSourcesService,
    private readonly settings: SettingsStoreService, private readonly numbering: DocumentNumberingService, private readonly snapshots: ProposalSnapshotsService,
    private readonly docs: IssuedDocumentsService, private readonly templates: DocumentTemplatesService) {}

  private audit(tx: Tx, actor: Actor, owner: Proposal, revision: number, operation: string, reason?: string) {
    return tx.auditLog.create({ data: { module: 'proposals', action: operation === 'CREATED' ? 'CREATE' : 'UPDATE',
      entityType: 'Proposal', entityId: owner.id, actorUserId: actor.sub, newValues: { revision, operation, reason: reason ?? null } } });
  }

  list(actor: Actor, input: unknown) {
    const q = object(input, ['page', 'limit', 'search', 'status', 'clientId', 'dealId', 'departmentId', 'assignedToId', 'from', 'until']);
    const { page, size, skip } = pageNumbers(q.page, q.limit);
    return this.txs.db.$transaction(async tx => {
      const scope = await this.access.where(tx, actor);
      const search = q.search === undefined || q.search === '' ? '' : requiredText(q.search, 'search', 180);
      const status = q.status === undefined ? undefined : choice(q.status, states, 'proposal state');
      const filters = Object.fromEntries(['clientId', 'dealId', 'departmentId', 'assignedToId'].filter(key => q[key] !== undefined)
        .map(key => [key, idText(q[key])]));
      const today = dateOnly(previewDay(undefined), 'today');
      const dated: Prisma.ProposalRevisionWhereInput = {
        ...(status === 'EXPIRED' ? { OR: [{ status }, { status: { in: ['ISSUED', 'SENT'] }, validUntil: { lt: today } }] } :
          { status, ...(['ISSUED', 'SENT'].some(value => value === status) ? { validUntil: { gte: today } } : {}) }),
        ...(q.from || q.until ? { proposalDate: { gte: q.from ? dateOnly(q.from, 'start date') : undefined,
          lte: q.until ? dateOnly(q.until, 'end date') : undefined } } : {}),
      };
      const revisionWhere: Prisma.ProposalRevisionWhereInput = { ...dated, ...(status === 'SUPERSEDED' ? {} : { current: true }) };
      const where: Prisma.ProposalWhereInput = { ...scope, ...filters, revisions: { some: revisionWhere },
        ...(search ? { OR: [{ number: { contains: search } }, { draftReference: { contains: search } },
          { revisions: { some: { ...revisionWhere, subject: { contains: search } } } }] } : {}) };
      const [rows, total] = await Promise.all([tx.proposal.findMany({ where, skip, take: size,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], include: { client: { select: { displayName: true, legalName: true } },
          revisions: { where: revisionWhere, orderBy: { revision: 'desc' }, take: 1 } } }), tx.proposal.count({ where })]);
      return { items: rows.map(({ revisions: [row], ...owner }) => ({ ...owner, ...result(row), id: owner.id, subject: row.subject })),
        page, limit: size, total };
    }, { isolationLevel: 'RepeatableRead' });
  }

  detail(actor: Actor, key: string, rawRevision?: number) {
    return this.txs.db.$transaction(async tx => {
      const owner = await this.access.row(tx, actor, idText(key));
      const row = await this.revision(tx, owner.id, rawRevision);
      const [history, document, attachments] = await Promise.all([tx.proposalRevision.findMany({
        where: { proposalId: owner.id }, orderBy: { revision: 'desc' }, select: { revision: true, version: true, status: true,
          subject: true, validUntil: true, issuedAt: true, id: true } }),
        tx.commercialDocument.findUnique({ where: { proposalRevisionId: row.id }, select: documentStatus }),
        tx.commercialAttachment.findMany({ where: { proposalRevisionId: row.id, media: { deletedAt: null } },
          select: { id: true, media: { select: { originalName: true, scanStatus: true } } } })]);
      return { ...owner, currentRevision: { ...row, ...result(row) }, history, document, attachments };
    }, { isolationLevel: 'RepeatableRead' });
  }

  private async prepare(tx: Tx, actor: Actor, owner: Pick<Proposal, 'clientId' | 'departmentId' | 'assignedToId'>,
    body: Record<string, unknown>) {
    const proposalDate = dateOnly(body.proposalDate ?? previewDay(undefined), 'proposal date');
    const validUntil = dateOnly(body.validUntil, 'validity date');
    if (validUntil < proposalDate) bad('validity date');
    const preparedById = idText(body.preparedById ?? (actor.userType === 'EMPLOYEE' ? actor.sub : owner.assignedToId));
    await this.access.employee(tx, owner.departmentId, preparedById);
    const contactId = optionalId(body.contactId);
    await this.sources.contacts(tx, owner.clientId, contactId, null);
    return { subject: requiredText(body.subject, 'proposal subject', 180), proposalDate, validUntil, preparedById, contactId,
      templateId: body.templateId == null || body.templateId === '' ? null : requiredText(body.templateId, 'template identifier', 30, /^[a-z0-9-]+$/i),
      content: proposalContent(body.content, body.preset) };
  }

  create(actor: Actor, input: unknown) {
    const body = object(input, [...editable, 'clientId', 'dealId', 'quotationRevisionId', 'departmentId', 'assignedToId']);
    return this.txs.write(async tx => {
      await this.access.where(tx, actor, p.proposalCreate);
      const { refs } = await this.access.source(tx, actor, body);
      await this.access.destination(tx, actor, refs);
      const data = await this.prepare(tx, actor, refs, body);
      const owner = await tx.proposal.create({ data: { ...refs, draftReference: 'PD-' + randomBytes(9).toString('hex'),
        revisions: { create: { ...data, revision: 1 } } }, include: { revisions: true } });
      await this.audit(tx, actor, owner, 1, 'CREATED');
      return { id: owner.id, draftReference: owner.draftReference, currentRevision: result(owner.revisions[0]) };
    });
  }

  update(actor: Actor, key: string, input: unknown) {
    const body = object(input, [...editable, 'version']);
    return this.txs.write(async tx => {
      const owner = await this.access.row(tx, actor, idText(key), p.proposalEdit, true);
      const old = await this.revision(tx, owner.id);
      checkVersion(body.version, old.version);
      if (old.status !== 'DRAFT') throw new ConflictException('Only a proposal draft can be edited.');
      const data = await this.prepare(tx, actor, owner, { ...old, proposalDate: day(old.proposalDate), validUntil: day(old.validUntil), ...body });
      const row = await tx.proposalRevision.update({ where: { id: old.id }, data: { ...data, version: { increment: 1 } } });
      await this.audit(tx, actor, owner, row.revision, 'DRAFT_UPDATED');
      return result(row);
    });
  }

  async action(actor: Actor, key: string, input: unknown, rawAction: string) {
    const action = choice(rawAction, commands, 'proposal operation');
    const body = object(input, ['version', 'revision', 'reason', 'templateId']);
    const permission = { issue: p.proposalIssue, revise: p.proposalRevise, expire: p.proposalCancel, cancel: p.proposalCancel }[action];
    const proposed = await this.txs.write(async tx => {
      const owner = await this.access.row(tx, actor, idText(key), permission, true);
      const row = await this.revision(tx, owner.id, integer(body.revision, 'revision number', 1, 2147483646));
      if (action === 'issue' && row.issuedAt) return { ...result(row), number: owner.number, doc: await tx.commercialDocument.findUnique({
        where: { proposalRevisionId: row.id }, select: documentStatus }) };
      checkVersion(body.version, row.version);
      if (action === 'revise') {
        if (!row.current || row.status === 'DRAFT') throw new ConflictException('Finish or cancel the existing draft before revising.');
        const prior = row.issuedAt ? row : await tx.proposalRevision.findFirst({ where: { proposalId: owner.id, issuedAt: { not: null } },
          orderBy: { revision: 'desc' } });
        if (!prior) throw new ConflictException('Issue a proposal before creating another revision.');
        await tx.proposalRevision.update({ where: { id: row.id }, data: { current: false, version: { increment: 1 } } });
        const next = await tx.proposalRevision.create({ data: { proposalId: owner.id, revision: row.revision + 1, subject: prior.subject,
          proposalDate: prior.proposalDate, validUntil: prior.validUntil, preparedById: prior.preparedById, contactId: prior.contactId,
          templateId: prior.templateId, content: prior.content as Prisma.InputJsonValue } });
        await this.audit(tx, actor, owner, next.revision, 'REVISED');
        return { ...result(next), number: owner.number, doc: null };
      }
      const today = previewDay(undefined);
      if (action === 'expire' || action === 'cancel') {
        const reason = action === 'cancel' ? requiredText(body.reason, 'cancellation reason', 500) : undefined;
        if (action === 'expire' ? !['ISSUED', 'SENT'].includes(row.status) || day(row.validUntil) >= today :
          !['DRAFT', 'ISSUED', 'SENT'].includes(row.status)) throw new ConflictException('This proposal cannot make that transition.');
        const status = action === 'expire' ? 'EXPIRED' : 'CANCELLED';
        const changed = await tx.proposalRevision.update({ where: { id: row.id }, data: { status, version: { increment: 1 } } });
        await this.audit(tx, actor, owner, row.revision, status, reason);
        return { ...result(changed), number: owner.number, doc: null };
      }
      if (!row.current || row.status !== 'DRAFT' || day(row.proposalDate) > today || day(row.validUntil) < today)
        throw new ConflictException('Select a current, valid proposal draft.');
      const snapshot = await this.snapshots.capture(tx, actor, owner, row);
      await this.settings.lockInstallation(tx);
      const now = new Date();
      const number = owner.number ?? (await this.numbering.allocate(tx, 'PROPOSAL', 'proposal-' + owner.id, now)).number;
      const prior = await tx.proposalRevision.findMany({ where: { proposalId: owner.id, status: { in: ['ISSUED', 'SENT'] } } });
      for (const entry of prior) {
        await tx.proposalRevision.update({ where: { id: entry.id }, data: { status: 'SUPERSEDED', version: { increment: 1 } } });
        await this.audit(tx, actor, owner, entry.revision, 'SUPERSEDED');
      }
      const issuedSnapshot = { ...snapshot, number, revisionLabel: label(row.revision), issuedAt: now.toISOString() };
      const issued = await tx.proposalRevision.update({ where: { id: row.id },
        data: { status: 'ISSUED', issuedAt: now, issuedSnapshot, version: { increment: 1 } } });
      if (!owner.number) await tx.proposal.update({ where: { id: owner.id }, data: { number } });
      const doc = await this.docs.queue(tx, 'PROPOSAL', row.id, issuedSnapshot, body.templateId ?? row.templateId ?? undefined);
      await this.audit(tx, actor, owner, row.revision, 'ISSUED');
      return { ...result(issued), number, doc };
    });
    return { ...proposed, doc: proposed.doc && await this.docs.render(proposed.doc.id) };
  }

  async revision(tx: Tx, id: string, revision?: number) {
    const row = await tx.proposalRevision.findFirst({ where: { proposalId: id, ...(revision === undefined ? { current: true } : { revision }) } });
    if (!row) throw new NotFoundException('Proposal revision not found.');
    return row;
  }

  async pdf(actor: Actor, key: string, revision: number, mode: 'preview' | 'inline' | 'download' | 'retry') {
    const permission = mode === 'preview' ? p.preview : p.download;
    const data = await this.txs.db.$transaction(async tx => {
      const owner = await this.access.row(tx, actor, idText(key), permission);
      const row = await this.revision(tx, owner.id, revision);
      if (mode === 'preview') {
        if (!row.current || row.status !== 'DRAFT') throw new ConflictException('Only a current draft can be previewed.');
        return { snapshot: await this.snapshots.capture(tx, actor, owner, row), logo: await this.docs.branding(tx),
          layout: await this.templates.previewLayout(tx, 'PROPOSAL', row.templateId ?? undefined) };
      }
      const doc = await tx.commercialDocument.findUnique({ where: { proposalRevisionId: row.id } });
      if (!doc) throw new NotFoundException('This issuance has no rendered document.');
      if (mode === 'retry') await this.access.row(tx, actor, owner.id, p.proposalIssue);
      return { doc };
    });
    if ('snapshot' in data) return this.docs.draft('PROPOSAL', data.snapshot, data.layout, data.logo ?? null);
    return mode === 'retry' ? this.docs.render(data.doc.id) : this.docs.file(data.doc, mode === 'inline');
  }
}
