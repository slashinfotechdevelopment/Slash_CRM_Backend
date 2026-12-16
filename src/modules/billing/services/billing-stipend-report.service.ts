import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { CatalogAccessService } from '../../catalog/services/catalog-access.service';
import { ClientAccessService } from '../../clients/services/client-access.service';
import { D, fixed } from '../../quotations/utils/quotation-calculation.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { dateOnly, object } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { TrainingAccessService } from '../../training/services/training-access.service';
import { trainingPermissions } from '../../training/constants/training-permissions.constants';
import { BillingAccessService, p } from './billing-access.service';

@Injectable()
export class BillingStipendReportService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: BillingAccessService,
    private readonly grants: CatalogAccessService, private readonly clients: ClientAccessService, private readonly training: TrainingAccessService) {}

  read(actor: Actor, input: unknown) {
    const body = object(input, ['from', 'to']);
    const from = body.from ? dateOnly(body.from, 'stipend period start') : undefined;
    const to = body.to ? dateOnly(body.to, 'stipend period end') : undefined;
    return this.txs.db.$transaction(async tx => {
      const client = await this.access.clientScope(tx, actor);
      const batch = await this.training.where(tx, actor, trainingPermissions.stipend_view);
      const financeScope = await this.grants.resolve(tx, actor, p.report, 'execution');
      const view = await this.grants.resolve(tx, actor, p.view, 'execution');
      const enrollmentScope = (grant: typeof financeScope): Prisma.TrainingEnrollmentWhereInput => {
        if (grant.scopes.includes('ALL')) return {};
        return { OR: [...grant.scopes.includes('OWN') ? [{ createdById: actor.sub }] : [],
          { client: this.clients.where({ ...grant, scopes: grant.scopes.filter(scope => scope !== 'OWN') }) }] };
      };
      const where: Prisma.TrainingStipendWhereInput = { periodStart: { gte: from, lte: to },
        enrollment: { financialType: 'STIPEND_BASED', client, placements: { some: { activeSlot: 1, batch } },
          AND: [enrollmentScope(financeScope), enrollmentScope(view)] } };
      const rows = await tx.trainingStipend.findMany({ where, select: {
        currency: true, status: true, amount: true, adjustments: { select: { amount: true } },
      } });
      const values = new Map<string, { currency: string; status: string; count: number; amount: ReturnType<typeof D> }>();
      for (const row of rows) {
        const key = row.currency + ':' + row.status;
        const value = values.get(key) ?? { currency: row.currency, status: row.status, amount: D(), count: 0 };
        value.amount = row.adjustments.reduce((sum, adjust) => sum.plus(adjust.amount), value.amount.plus(row.amount));
        value.count++;
        values.set(key, value);
      }
      return [...values.values()].map(row => ({ ...row, amount: fixed(row.amount) }));
    });
  }
}
