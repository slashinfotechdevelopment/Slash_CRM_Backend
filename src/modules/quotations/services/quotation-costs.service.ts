import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { bad, choice, decimal, object, requiredText } from '../../settings/utils/settings-input.util';
import { type Actor, QuotationAccessService } from './quotation-access.service';
import { amountLimit, D, profitability, rounded } from '../utils/quotation-calculation.util';
import { editable, revisionAt, version } from './quotation-drafts.service';
import { recordQuotation } from '../repositories/quotation-history.repository';
import { id } from '../utils/quotation-input.util';
import { quotationPermissions as p } from '../constants/quotation-permissions.constants';
import { QuotationTransactionsService } from './quotation-transactions.service';

export const categories = ['EMPLOYEE_EFFORT', 'INFRASTRUCTURE', 'THIRD_PARTY', 'OUTSOURCING', 'OPERATIONS', 'CONTINGENCY', 'OTHER'] as const;

@Injectable()
export class QuotationCostsService {
  constructor(private readonly transactions: QuotationTransactionsService, private readonly access: QuotationAccessService) {}

  read(actor: Actor, identifier: string, revision?: number) {
    return this.transactions.db.$transaction(async tx => {
      const quote = await this.access.row(tx, actor, id(identifier));
      const row = await revisionAt(tx, quote.id, revision);
      if (!row.current) await this.access.require(tx, actor, p.history, quote);
      const showCost = await this.access.allowed(tx, actor, p.costView, quote);
      const showProfit = await this.access.allowed(tx, actor, p.profit, quote);
      if (!showCost && !showProfit) throw new ForbiddenException('Quotation cost or profitability access is required.');
      const costs = await tx.quotationCost.findMany({ where: { revisionId: row.id, retiredAt: null },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
      const totals = row.totals as { selected: { net: string; items: { key: string }[] } };
      const selected = new Set(totals.selected.items.map(item => item.key));
      const total = costs.reduce((n, line) => line.itemKey && !selected.has(line.itemKey) ?
        n : n.plus(rounded(D(line.quantity).mul(line.unitCost))), D());
      return { ...(showCost ? { entries: costs.map(({ id, itemKey, category, description, quantity, unitCost }) =>
        ({ id, itemKey, category, description, quantity: quantity.toString(), unitCost: unitCost.toString() })) } : {}),
      ...(showProfit ? { profitability: profitability(totals.selected.net, total) } : {}),
      editable: row.current && editable.some(status => status === row.status) && await this.access.allowed(tx, actor, p.costEdit, quote),
      version: row.version };
    }, { isolationLevel: 'RepeatableRead' });
  }

  save(actor: Actor, identifier: string, raw: unknown) {
    const body = object(raw, ['version', 'entries']);
    return this.transactions.write(async tx => {
      const quote = await this.access.row(tx, actor, id(identifier), p.costEdit, true);
      await this.access.require(tx, actor, p.costView, quote);
      const row = await revisionAt(tx, quote.id);
      version(body.version, row.version);
      if (row.issuedAt || !editable.some(status => status === row.status)) throw new ConflictException('Only draft estimates may be changed.');
      if (!Array.isArray(body.entries) || body.entries.length > 100) bad('up to 100 estimate entries');
      const data = body.entries.map(entry => {
        const e = object(entry, ['itemKey', 'category', 'description', 'quantity', 'unitCost']);
        const itemKey = e.itemKey == null || e.itemKey === '' ? null : requiredText(e.itemKey, 'item key', 36);
        if (itemKey && !row.items.some(item => item.key === itemKey)) bad('estimate item on this revision');
        const quantity = decimal(e.quantity, 'estimate quantity', 4, '9999999999.9999');
        if (quantity.lte(0)) bad('positive estimate quantity');
        return { itemKey, category: choice(e.category, categories, 'estimate category'),
          description: requiredText(e.description, 'estimate description', 250), quantity,
          unitCost: decimal(e.unitCost, 'estimate unit cost', 4, amountLimit), revisionId: row.id, createdById: actor.sub };
      });
      if (data.reduce((sum, value) => sum.plus(rounded(D(value.quantity).mul(value.unitCost))), D()).gt(amountLimit)) bad('total estimate');
      await tx.quotationCost.updateMany({ where: { revisionId: row.id, retiredAt: null }, data: { retiredAt: new Date() } });
      if (data.length) await tx.quotationCost.createMany({ data });
      const saved = await tx.quotationRevision.update({ where: { id: row.id }, data: { version: { increment: 1 }, updatedById: actor.sub } });
      await recordQuotation(tx, actor, { quoteId: quote.id, revisionId: row.id, action: 'ESTIMATES_UPDATED', audit: 'UPDATE', version: saved.version });
      return { version: saved.version };
    });
  }
}
