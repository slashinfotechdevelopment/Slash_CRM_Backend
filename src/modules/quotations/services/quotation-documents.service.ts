import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { commercialPermissions as p } from '../../commercial-documents/constants/document-permissions.constants';
import { DocumentTemplatesService } from '../../commercial-documents/services/document-templates.service';
import { documentStatus, IssuedDocumentsService } from '../../commercial-documents/services/issued-documents.service';
import { bad, object } from '../../settings/utils/settings-input.util';
import { SettingsStoreService } from '../../settings/services/settings-store.service';
import { type Actor, QuotationAccessService } from './quotation-access.service';
import { revisionAt } from './quotation-drafts.service';
import { id } from '../utils/quotation-input.util';
import { quotationPermissions } from '../constants/quotation-permissions.constants';
import { QuotationSnapshotService } from './quotation-snapshot.service';
import { QuotationTransactionsService } from './quotation-transactions.service';
import type { Prisma } from '../../../generated/prisma/client';
import { Injectable } from '@nestjs/common';

function index(input: string) {
  if (!/^\d{1,10}$/.test(input) || Number(input) < 1 || Number(input) > 2147483646) bad('revision number');
  return Number(input);
}

@Injectable()
export class QuotationDocumentsService {
  constructor(
    private readonly txs: QuotationTransactionsService,
    private readonly access: QuotationAccessService,
    private readonly snapshots: QuotationSnapshotService,
    private readonly docs: IssuedDocumentsService,
    private readonly settings: SettingsStoreService,
    private readonly templates: DocumentTemplatesService,
  ) {}

  private async revision(actor: Actor, key: string, rev: string, permission?: string) {
    return this.txs.db.$transaction(async tx => {
      const quote = await this.access.row(tx, actor, id(key), permission);
      if (permission === undefined && !(await Promise.all([p.download, p.links, p.share, p.accept, p.acceptance, p.responses]
        .map(code => this.access.allowed(tx, actor, code, quote)))).some(Boolean))
        throw new ForbiddenException('Document status is outside your authorized scope.');
      const row = await revisionAt(tx, quote.id, index(rev));
      if (!row.current) await this.access.require(tx, actor, quotationPermissions.history, quote);
      return row;
    });
  }

  async status(actor: Actor, key: string, rev: string) {
    const row = await this.revision(actor, key, rev);
    return this.settings.db.commercialDocument.findUnique({ where: { quotationRevisionId: row.id }, select: documentStatus });
  }

  async download(actor: Actor, key: string, rev: string, inline?: string) {
    const row = await this.revision(actor, key, rev, p.download);
    const doc = await this.settings.db.commercialDocument.findUnique({ where: { quotationRevisionId: row.id } });
    if (!doc) throw new NotFoundException('This issuance has no rendered document.');
    return this.docs.file(doc, inline === 'true');
  }

  async preview(actor: Actor, key: string, rev: string, input: unknown) {
    const body = object(input, ['templateId']);
    const { snapshot, logo, layout } = await this.txs.db.$transaction(async tx => {
      const quote = await this.access.row(tx, actor, id(key), p.preview);
      const row = await revisionAt(tx, quote.id, index(rev));
      if (!row.current || row.issuedAt) throw new ConflictException('Only the current unissued draft can be previewed.');
      return { snapshot: await this.snapshots.capture(tx, actor, quote, row), logo: await this.docs.branding(tx),
        layout: await this.templates.previewLayout(tx, 'QUOTATION', body.templateId) };
    });
    return this.docs.draft('QUOTATION', snapshot, layout, logo);
  }

  async render(actor: Actor, key: string, rev: string, input: unknown) {
    const body = object(input, ['templateId', 'materialize']);
    const doc = await this.txs.write(async tx => {
      const quote = await this.access.row(tx, actor, id(key), quotationPermissions.issue, true);
      await this.access.require(tx, actor, p.download, quote);
      const row = await revisionAt(tx, quote.id, index(rev));
      if (!row.current) await this.access.require(tx, actor, quotationPermissions.history, quote);
      const existing = await tx.commercialDocument.findUnique({ where: { quotationRevisionId: row.id }, select: documentStatus });
      if (existing) return existing;
      if (body.materialize !== true || !row.issuedAt || !row.issuedSnapshot)
        throw new ConflictException('Select historical materialization for an existing issued snapshot.');
      await this.settings.lockInstallation(tx);
      const saved = await this.docs.queue(tx, 'QUOTATION', row.id, row.issuedSnapshot as Prisma.InputJsonValue, body.templateId, true);
      await tx.auditLog.create({ data: { module: 'quotations', action: 'CREATE', entityType: 'HistoricalDocument',
        entityId: saved.id, actorUserId: actor.sub, newValues: { revision: row.revision, provenance: saved.provenance } } });
      return saved;
    });
    return this.docs.render(doc.id);
  }
}
