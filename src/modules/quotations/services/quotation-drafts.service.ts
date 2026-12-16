import { ConflictException, Injectable, NotFoundException, PreconditionFailedException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { Prisma, type QuotationItem } from '../../../generated/prisma/client';
import { integer, object } from '../../settings/utils/settings-input.util';
import type { Tx } from '../../settings/services/settings-store.service';
import { type Actor, QuotationAccessService } from './quotation-access.service';
import { QuotationDraftService, termsOf } from './quotation-draft.service';
import { recordQuotation } from '../repositories/quotation-history.repository';
import { createFields, day, id, quoteFields } from '../utils/quotation-input.util';
import { itemData, storedInput } from './quotation-items.service';
import { quotationPermissions as p } from '../constants/quotation-permissions.constants';
import { QuotationSourcesService } from './quotation-sources.service';
import { QuotationTransactionsService } from './quotation-transactions.service';

export const editable = ['DRAFT', 'PENDING_APPROVAL', 'APPROVAL_REJECTED', 'APPROVED'] as const;
export const withLines = { items: { orderBy: [{ sortOrder: 'asc' }, { key: 'asc' }] } } satisfies Prisma.QuotationRevisionInclude;

export function version(value: unknown, current: number) {
  if (integer(value, 'quotation version', 1, 2147483646) !== current)
    throw new PreconditionFailedException('This quotation changed. Reload before continuing.');
}

export async function revisionAt(tx: Tx, quoteId: string, revision?: number) {
  const row = await tx.quotationRevision.findFirst({ where: { quotationId: quoteId,
    ...(revision === undefined ? { current: true } : { revision }) }, include: withLines });
  if (!row) throw new NotFoundException('Quotation revision not found.');
  return row;
}

@Injectable()
export class QuotationDraftsService {
  constructor(private readonly transactions: QuotationTransactionsService, private readonly access: QuotationAccessService,
    private readonly sources: QuotationSourcesService, private readonly draft: QuotationDraftService) {}

  create(actor: Actor, value: unknown, preview: boolean) {
    const body = object(value, createFields);
    const perform = async (tx: Tx) => {
      const { refs, deal, dealTerms } = await this.sources.source(tx, actor, body);
      const result = await this.draft.prepare(tx, actor, refs, body, deal);
      if (preview) return { terms: result.data.terms, totals: result.data.totals,
        items: result.lines.map(line => line.input), dealTerms: dealTerms ?? null };
      const quote = await tx.quotation.create({ data: { ...refs, dealTerms,
        draftReference: 'DQT-' + randomBytes(9).toString('hex').toUpperCase() } });
      const revision = await tx.quotationRevision.create({ data: { ...result.data, quotationId: quote.id, revision: 1, updatedById: actor.sub } });
      await this.storeItems(tx, revision.id, result.lines.map(item => itemData(revision.id, item)), []);
      await recordQuotation(tx, actor, { quoteId: quote.id, revisionId: revision.id, action: 'DRAFT_CREATED', audit: 'CREATE', next: 'DRAFT', version: 1 });
      return { id: quote.id, draftReference: quote.draftReference, revision: 1, version: revision.version };
    };
    return preview ? this.transactions.db.$transaction(perform, { isolationLevel: 'RepeatableRead', timeout: 15000 }) :
      this.transactions.write(perform);
  }

  update(actor: Actor, identifier: string, value: unknown, preview: boolean) {
    const body = object(value, [...quoteFields, 'version']);
    const perform = async (tx: Tx) => {
      const quote = await this.access.row(tx, actor, id(identifier), p.edit, !preview);
      if (await tx.quotationAcceptance.findUnique({ where: { quotationId: quote.id }, select: { id: true } }))
        throw new ConflictException('Accepted quotations retain their issued commercial obligations.');
      const current = await revisionAt(tx, quote.id);
      version(body.version, current.version);
      if (current.issuedAt || !editable.some(status => status === current.status)) throw new ConflictException('This revision is immutable.');
      await this.sources.check(tx, actor, quote);
      const result = await this.draft.prepare(tx, actor, quote, { ...termsOf(current), subject: current.subject, currency: current.currency,
        quotationDate: day(current.quotationDate), contactId: current.contactId, addressId: current.addressId,
        preparedById: current.preparedById, internalNotes: current.internalNotes, items: current.items.map(storedInput), ...body },
      null, { revision: current, items: current.items });
      if (preview) return { terms: result.data.terms, totals: result.data.totals, items: result.lines.map(line => line.input) };
      const next = await tx.quotationRevision.update({ where: { id: current.id }, data: { ...result.data,
        status: 'DRAFT', version: { increment: 1 }, commercialVersion: { increment: 1 }, updatedById: actor.sub } });
      await this.storeItems(tx, next.id, result.lines.map(item => itemData(next.id, item)), current.items);
      await tx.quotation.update({ where: { id: quote.id }, data: { updatedAt: new Date() } });
      await recordQuotation(tx, actor, { quoteId: quote.id, revisionId: next.id, action: 'DRAFT_UPDATED', audit: 'UPDATE',
        previous: current.status, next: 'DRAFT', version: next.version });
      return { id: quote.id, revision: next.revision, version: next.version };
    };
    return preview ? this.transactions.db.$transaction(perform, { isolationLevel: 'RepeatableRead', timeout: 15000 }) :
      this.transactions.write(perform);
  }

  private async storeItems(tx: Tx, revisionId: string, next: Prisma.QuotationItemUncheckedCreateInput[], prior: QuotationItem[]) {
    const keys = new Set(next.map(item => item.key));
    const removed = prior.filter(item => !keys.has(item.key)).map(item => item.key);
    if (removed.length) {
      await tx.quotationCost.updateMany({ where: { revisionId, itemKey: { in: removed }, retiredAt: null }, data: { retiredAt: new Date() } });
      await tx.quotationItem.deleteMany({ where: { revisionId, key: { in: removed } } });
    }
    for (const item of next) {
      await tx.quotationItem.upsert({ where: { revisionId_key: { revisionId, key: item.key } }, create: item,
        update: { ...item, sourceSnapshot: item.sourceSnapshot ?? Prisma.DbNull } });
    }
  }
}
