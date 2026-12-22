import { Injectable } from '@nestjs/common';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { QuotationAccessService } from '../../quotations/services/quotation-access.service';
import { DealAccessService } from '../../deals/services/deal-access.service';
import { ProjectAccessService } from '../../projects/services/project-access.service';
import { TrainingAccessService } from '../../training/services/training-access.service';
import { choice, idText, nullableText, object } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { BillingAccessService, p } from './billing-access.service';

@Injectable()
export class BillingLookupsService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: BillingAccessService,
    private readonly quotations: QuotationAccessService, private readonly deals: DealAccessService,
    private readonly projects: ProjectAccessService, private readonly training: TrainingAccessService) {}

  get(actor: Actor, input: unknown) {
    const raw = object(input, ['kind', 'search', 'clientId', 'acceptanceId']);
    const kind = choice(raw.kind, ['CLIENT', 'QUOTATION', 'DEAL', 'PROJECT', 'ENROLLMENT', 'CHANGE_ORDER', 'ADDRESS', 'TAX_CODE', 'MILESTONE'], 'billing lookup kind');
    const acceptanceId = kind === 'QUOTATION' && raw.acceptanceId !== undefined ? idText(raw.acceptanceId) : undefined;
    const search = nullableText(raw.search, 'search', 100);
    const contains = search ? { contains: search } : undefined;
    return this.txs.db.$transaction(async tx => {
      await this.access.owner(tx, actor, p.view);
      const client = { AND: [await this.access.clientScope(tx, actor), { deletedAt: null, status: 'ACTIVE' as const }] };
      const select = { id: true, displayName: true };
      if (kind === 'CLIENT') return (await tx.client.findMany({ where: { ...client, displayName: contains }, select,
        orderBy: { displayName: 'asc' }, take: 40 })).map(row => ({ id: row.id, label: row.displayName }));
      if (kind === 'ADDRESS') {
        const clientId = idText(raw.clientId);
        await this.access.destination(tx, actor, clientId, p.create);
        return (await tx.clientAddress.findMany({ where: { clientId, status: 'ACTIVE', deletedAt: null, billing: true },
          select: { id: true, label: true, city: true }, orderBy: { defaultBilling: 'desc' }, take: 40 }))
          .map(row => ({ id: row.id, label: [row.label, row.city].filter(Boolean).join(' / ') }));
      }
      if (kind === 'TAX_CODE' || kind === 'MILESTONE') await this.access.owner(tx, actor, p.create);
      if (kind === 'MILESTONE') return (await tx.projectMilestone.findMany({ where: { name: contains, project: {
        AND: [await this.projects.rows(tx, actor), { clientId: idText(raw.clientId), client }],
      } }, select: { id: true, name: true, project: { select: { name: true } } }, orderBy: { name: 'asc' }, take: 40 }))
        .map(row => ({ id: row.id, label: row.project.name + ' / ' + row.name }));
      if (kind === 'TAX_CODE') return (await tx.organizationTaxCode.findMany({ where: { name: contains },
        select: { id: true, name: true, code: true }, orderBy: { code: 'asc' }, take: 40 }))
        .map(row => ({ id: row.id, label: row.code + ' / ' + row.name }));
      if (kind === 'QUOTATION') {
        const grant = await this.quotations.grant(tx, actor, 'quotations.view');
        return (await tx.quotationAcceptance.findMany({ where: { id: acceptanceId, quotation: { AND: [this.quotations.where(grant),
          { client }] }, revision: { subject: contains } },
          select: { id: true, revision: { select: { subject: true } }, quotation: { select: { client: { select } } } }, orderBy: { confirmedAt: 'desc' }, take: 40 }))
          .map(row => ({ id: row.id, label: row.revision.subject + ' / ' + row.quotation.client.displayName }));
      }
      if (kind === 'DEAL') {
        const grant = await this.deals.grant(tx, actor, 'deals.view');
        return (await tx.deal.findMany({ where: { AND: [this.deals.where(grant), { client, deletedAt: null,
          status: { in: ['CONFIRMED', 'COMPLETED'] }, title: contains }] },
          select: { id: true, code: true, title: true }, orderBy: { createdAt: 'desc' }, take: 40 }))
          .map(row => ({ id: row.id, label: row.code + ' / ' + row.title }));
      }
      if (kind === 'PROJECT') return (await tx.project.findMany({ where: { AND: [
        await this.projects.rows(tx, actor), { client, name: contains }] }, select: { id: true, name: true, number: true },
        orderBy: { createdAt: 'desc' }, take: 40 })).map(row => ({ id: row.id, label: [row.number, row.name].filter(Boolean).join(' / ') }));
      if (kind === 'ENROLLMENT') return (await tx.trainingEnrollment.findMany({ where: { client: { ...client, displayName: contains },
        OR: [{ financialType: null }, { financialType: 'FEE_BASED' }],
        placements: { some: { activeSlot: 1, batch: await this.training.where(tx, actor) } } },
        select: { id: true, client: { select }, participantId: true }, orderBy: { createdAt: 'desc' }, take: 40 }))
        .map(row => ({ id: row.id, label: row.client.displayName + ' / ' + row.id }));
      const project = await this.projects.rows(tx, actor, 'change_orders.view');
      return (await tx.changeOrderAcceptance.findMany({ where: { order: { project: { AND: [project, { client, name: contains }] } } },
        select: { id: true, order: { select: { project: { select: { name: true } } } } },
        orderBy: { confirmedAt: 'desc' }, take: 40 })).map(row => ({ id: row.id, label: row.order.project.name + ' / ' + row.id }));
    });
  }
}
