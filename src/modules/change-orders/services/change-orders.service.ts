import { randomBytes } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ClientAccessService } from '../../clients/services/client-access.service';
import { Prisma, type ChangeOrderRevision } from '../../../generated/prisma/client';
import { list, record, string } from '../../commercial-documents/utils/document-projection.util';
import { DocumentTemplatesService } from '../../commercial-documents/services/document-templates.service';
import { documentStatus, IssuedDocumentsService } from '../../commercial-documents/services/issued-documents.service';
import { executionAudit } from '../../projects/repositories/execution-audit.repository';
import { executionPermissions as p } from '../../projects/constants/execution-permissions.constants';
import { ensureOpen, ProjectAccessService } from '../../projects/services/project-access.service';
import { effectiveTax } from '../../settings/repositories/commercial-tax-context.repository';
import { day } from '../../quotations/utils/quotation-input.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { DocumentNumberingService, previewDay } from '../../settings/documents/services/document-numbering.service';
import { checkVersion, choice, dateOnly, idText, nullableText, object, pageNumbers } from '../../settings/utils/settings-input.util';
import { SettingsStoreService, type Actor } from '../../settings/services/settings-store.service';
import { activeChange, ChangeOrderAccessService, changeEditors } from './change-order-access.service';
import { ChangeOrderApprovalsService } from './change-order-approvals.service';
import { ChangeOrderPricingService } from './change-order-pricing.service';

const editable = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED_INTERNAL'];
const capture = (value: unknown): Prisma.InputJsonObject => JSON.parse(JSON.stringify(value));

@Injectable()
export class ChangeOrdersService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: ChangeOrderAccessService,
    private readonly projects: ProjectAccessService, private readonly clients: ClientAccessService, private readonly pricing: ChangeOrderPricingService,
    private readonly approvals: ChangeOrderApprovalsService, private readonly settings: SettingsStoreService,
    private readonly numbering: DocumentNumberingService, private readonly docs: IssuedDocumentsService, private readonly templates: DocumentTemplatesService) {}

  list(actor: Actor, query: unknown) {
    const body = object(query, ['projectId', 'page', 'limit', 'pending']);
    const { page, size, skip } = pageNumbers(body.page, body.limit);
    const pending = body.pending === 'true';
    return this.txs.db.$transaction(async tx => {
      const scope = await this.projects.rows(tx, actor, p.changeView, ...(pending ? [p.changeDecide] : []));
      const where = { projectId: body.projectId === undefined ? undefined : idText(body.projectId), project: scope,
        revisions: pending ? { some: { current: true, status: 'PENDING_APPROVAL' } } : undefined };
      const [items, total] = await Promise.all([
        tx.changeOrder.findMany({ where, include: { project: { select: { id: true, number: true, name: true } },
          revisions: { where: { current: true }, select: { id: true, revision: true, status: true, subject: true, validUntil: true }, take: 1 } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip, take: size }),
        tx.changeOrder.count({ where }),
      ]);
      return { items, total, page, limit: size };
    });
  }

  detail(actor: Actor, id: string) {
    return this.txs.db.$transaction(async tx => {
      const { order, project, revision } = await this.access.row(tx, actor, id);
      const [history, document, acceptance, activity] = await Promise.all([
        tx.changeOrderRevision.findMany({ where: { orderId: id }, select: { id: true, revision: true, status: true,
          current: true, subject: true, issuedAt: true }, orderBy: { revision: 'desc' } }),
        tx.commercialDocument.findUnique({ where: { changeOrderRevisionId: revision.id }, select: documentStatus }),
        tx.changeOrderAcceptance.findUnique({ where: { orderId: id }, select: { id: true, revisionId: true, channel: true,
          confirmedAt: true, name: true, designation: true, documentHash: true, snapshotHash: true } }),
        tx.auditLog.findMany({ where: { module: 'execution', entityType: 'ChangeOrder', entityId: id },
          select: { actorUserId: true, createdAt: true, newValues: true }, orderBy: { createdAt: 'desc' }, take: 100 }),
      ]);
      return { ...order, project: { id: project.id, name: project.name, number: project.number, source: project.source,
        currency: project.currency }, revision, history, document, acceptance, activity };
    });
  }

  choices(actor: Actor, projectId: string) {
    return this.txs.db.$transaction(async tx => {
      await this.projects.row(tx, actor, projectId, p.changeEdit);
      const at = dateOnly(previewDay(undefined), 'document date');
      const [taxes, paymentTerms] = await Promise.all([
        tx.organizationTaxCode.findMany({ where: { versions: { some: effectiveTax(at) } },
          select: { id: true, name: true, code: true }, orderBy: { name: 'asc' }, take: 100 }),
        tx.paymentTerms.findMany({ where: { status: 'ACTIVE' }, select: { id: true, name: true, code: true },
          orderBy: { name: 'asc' }, take: 100 }),
      ]);
      return { taxes, paymentTerms };
    });
  }

  preview(actor: Actor, projectId: string, input: unknown) {
    return this.txs.db.$transaction(async tx => {
      const project = await this.projects.row(tx, actor, projectId, p.changeEdit);
      const draft = await this.pricing.prepare(tx, actor, project, input, []);
      return { content: record(draft.draft.content) };
    });
  }

  create(actor: Actor, projectId: string, input: unknown) {
    return this.txs.write(async tx => {
      const project = await this.projects.row(tx, actor, projectId, p.changeEdit, true);
      ensureOpen(project);
      const data = await this.pricing.prepare(tx, actor, project, input, []);
      const order = await tx.changeOrder.create({ data: { projectId, createdById: actor.sub,
        draftReference: 'CO-D-' + randomBytes(9).toString('hex').toUpperCase() } });
      const revision = await tx.changeOrderRevision.create({ data: { ...data, orderId: order.id, revision: 1 } });
      await executionAudit(tx, actor, 'ChangeOrder', order.id, 'CREATE', { revision: 1 });
      return { id: order.id, draftReference: order.draftReference, revision };
    });
  }

  update(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['version', 'draft']);
    return this.txs.write(async tx => {
      const { order, project, revision } = await this.access.row(tx, actor, id, p.changeEdit, true);
      ensureOpen(project);
      checkVersion(body.version, revision.version);
      if (!editable.includes(revision.status)) throw new ConflictException('This released revision is immutable. Start a new revision.');
      const data = await this.pricing.prepare(tx, actor, project, body.draft, changeEditors(revision, order.createdById));
      const row = await tx.changeOrderRevision.update({ where: { id: revision.id },
        data: { ...data, status: 'DRAFT', approval: Prisma.DbNull, version: { increment: 1 } } });
      await executionAudit(tx, actor, 'ChangeOrder', id, 'UPDATE', { action: 'EDIT', revision: row.revision, version: row.version });
      return row;
    });
  }

  act(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['version', 'action', 'reason', 'templateId']);
    const action = choice(body.action, ['SUBMIT', 'APPROVE', 'REJECT', 'ISSUE', 'REVISE', 'CANCEL'] as const, 'Change Order action');
    const reason = nullableText(body.reason, 'reason', 1000) ?? null;
    const permission = action === 'APPROVE' || action === 'REJECT' ? p.changeDecide : action === 'ISSUE' ? p.changeIssue : p.changeEdit;
    return this.txs.write(async tx => {
      if (action === 'ISSUE') await this.settings.lockInstallation(tx);
      const { project, order, revision } = await this.access.row(tx, actor, id, permission, true);
      if (action !== 'CANCEL') ensureOpen(project);
      if (action === 'ISSUE' && activeChange(revision) && body.version === revision.version - 1) {
        const existing = await tx.commercialDocument.findUnique({ where: { changeOrderRevisionId: revision.id }, select: documentStatus });
        if (existing) return { id, number: order.number, status: revision.status, document: existing, revision };
      }
      checkVersion(body.version, revision.version);
      if (await tx.changeOrderAcceptance.findUnique({ where: { orderId: id } }))
        throw new ConflictException('The accepted Change Order is immutable.');
      if (action === 'ISSUE') return this.issue(tx, actor, project, order, revision, body.templateId);
      if (action === 'REVISE') {
        if (editable.includes(revision.status) || revision.status === 'CANCELLED' || !reason)
          throw new ConflictException('Revision requires a released Change Order and a reason.');
        await tx.changeOrderRevision.update({ where: { id: revision.id }, data: {
          current: false, version: { increment: 1 }, status: ['ISSUED', 'SENT', 'REVISION_REQUESTED'].includes(revision.status) ?
            'SUPERSEDED' : revision.status,
        } });
        const row = await tx.changeOrderRevision.create({ data: { orderId: id, revision: revision.revision + 1,
          subject: revision.subject, validUntil: revision.validUntil, draft: capture(revision.draft) } });
        await executionAudit(tx, actor, 'ChangeOrder', id, 'UPDATE', { action, reason, revision: row.revision });
        return row;
      }
      if (action === 'CANCEL' && (revision.status === 'CANCELLED' || !reason))
        throw new ConflictException('Cancellation requires an eligible Change Order and a reason.');
      let status = 'CANCELLED', approval: Prisma.InputJsonObject | undefined;
      if (action === 'SUBMIT') {
        if (!editable.includes(revision.status)) throw new ConflictException('Only an editable revision can be submitted.');
        const result = await this.approvals.submitting(tx, actor, project, order, revision);
        approval = capture(result); status = result.rule ? 'PENDING_APPROVAL' : 'DRAFT';
      } else if (action === 'APPROVE' || action === 'REJECT') {
        if (action === 'REJECT' && !reason) throw new ConflictException('Rejection requires a reason.');
        const result = await this.approvals.deciding(tx, actor, project, order, revision);
        status = action === 'APPROVE' ? 'APPROVED' : 'REJECTED_INTERNAL';
        approval = capture(action === 'APPROVE' ? result : { digest: result.digest, rule: result.rule, reason, rejectedById: actor.sub });
      }
      const row = await tx.changeOrderRevision.update({ where: { id: revision.id }, data: { status, approval, version: { increment: 1 } } });
      await executionAudit(tx, actor, 'ChangeOrder', id, 'UPDATE', { action, status, reason, revision: row.revision });
      return row;
    });
  }

  async draftPdf(actor: Actor, id: string, templateId?: string) {
    const data = await this.txs.db.$transaction(async tx => {
      const { revision } = await this.access.row(tx, actor, id);
      const template = await this.templates.select(tx, 'CHANGE_ORDER', templateId);
      return { content: record(revision.draft).content, layout: template.configuration, logo: await this.docs.branding(tx) };
    });
    return this.docs.draft('CHANGE_ORDER', data.content, data.layout, data.logo);
  }

  async pdf(actor: Actor, id: string, revisionId: string, render: boolean) {
    const doc = await this.txs.db.$transaction(async tx => {
      await this.access.row(tx, actor, id, render ? p.changeIssue : p.changeView);
      const row = await tx.commercialDocument.findFirst({ where: { changeOrderRevisionId: revisionId,
        changeOrderRevision: { orderId: id } }, select: { id: true, state: true, pdfBytes: true, sha256: true, snapshot: true } });
      if (!row) throw new NotFoundException('Released document not found.');
      return row;
    });
    return render ? this.docs.render(doc.id) : this.docs.file(doc);
  }

  private async issue(tx: Parameters<ChangeOrderAccessService['row']>[0], actor: Actor,
    project: Awaited<ReturnType<ChangeOrderAccessService['row']>>['project'],
    order: Awaited<ReturnType<ChangeOrderAccessService['row']>>['order'], row: ChangeOrderRevision, template: unknown) {
    if (!['DRAFT', 'APPROVED'].includes(row.status) || day(row.validUntil) < previewDay(undefined))
      throw new ConflictException('This Change Order is unavailable for issuance.');
    const client = await this.clients.parent(tx, actor, project.clientId, undefined, 'current', true);
    if (client.status !== 'ACTIVE') throw new ConflictException('The Project client is inactive.');
    const approval = await this.approvals.issuing(tx, project, order, row);
    const { content } = this.pricing.assertCommercial(row.draft);
    const [organization, now] = [await tx.organizationProfile.findUnique({ where: { id: 1 },
      select: { supplierState: true, gstin: true } }), new Date()];
    for (const item of list(content.items).map(record)) {
      const tax = record(item.tax), versionId = string(tax.versionId);
      if (!versionId) continue;
      const date = new Date(string(content.quotationDate) + 'T00:00:00Z');
      if (tax.supplierState !== organization?.supplierState || tax.supplierGstin !== organization?.gstin ||
          !await tx.organizationTaxVersion.findFirst({ where: { id: versionId, status: { in: ['PUBLISHED', 'RETIRED'] },
            effectiveFrom: { lte: date }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: date } }] }, select: { id: true } }))
        throw new ConflictException('Refresh the draft against the current supplier and effective tax settings.');
    }
    const number = order.number ?? (await this.numbering.allocate(tx, 'CHANGE_ORDER', order.id, now)).number;
    const snapshot = capture({ ...content, number, revision: row.revision, revisionLabel: 'R' + row.revision });
    if (!order.number) await tx.changeOrder.update({ where: { id: order.id }, data: { number } });
    const revision = await tx.changeOrderRevision.update({ where: { id: row.id }, data: {
      status: 'ISSUED', issuedAt: now, issuedSnapshot: snapshot, version: { increment: 1 },
    } });
    const document = await this.docs.queue(tx, 'CHANGE_ORDER', row.id, snapshot, template);
    await executionAudit(tx, actor, 'ChangeOrder', order.id, 'UPDATE', { action: 'ISSUE', revision: row.revision,
      number, documentId: document.id, approvalDigest: approval.digest });
    return { id: order.id, revision, number, status: revision.status, document };
  }
}
