import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { isEmail } from 'class-validator';
import type { Deal, Lead, Prisma } from '../../../generated/prisma/client';
import type { CatalogActor, CatalogGrant } from '../../catalog/services/catalog-access.service';
import { CatalogPersistenceService, catalogPage } from '../../catalog/services/catalog-persistence.service';
import { active, ClientAccessService, type Tx } from '../../clients/services/client-access.service';
import { clientPermissions as clients } from '../../clients/constants/client-permissions.constants';
import { ClientPersistenceService } from '../../clients/services/client-persistence.service';
import { ClientService, pageArguments } from '../../clients/services/client.service';
import { LeadCatalogService } from '../../leads/services/lead-catalog.service';
import { lockLead } from '../../leads/repositories/lead-enquiry.repository';
import { LeadReadsService } from '../../leads/services/lead-reads.service';
import { LeadWritesService } from '../../leads/services/lead-writes.service';
import { DealAccessService } from './deal-access.service';
import { DealAuditService } from './deal-audit.service';
import type { BusinessConvertLeadDto, DealClientSuggestionsDto, DealDraftDto, LeadConversionDealsDto, ReconcileLeadDto } from '../dto/deal.dto';
import { excludedCommercialDealStatuses } from '../constants/deal-lifecycle.constants';
import { dealPermissions as p } from '../constants/deal-permissions.constants';
import { DealService } from './deal.service';

@Injectable()
export class DealConversionService {
  constructor(private readonly tx: CatalogPersistenceService, private readonly reads: LeadReadsService,
    private readonly leads: LeadWritesService, private readonly catalog: LeadCatalogService,
    private readonly clients: ClientService, private readonly clientAccess: ClientAccessService,
    private readonly clientHistory: ClientPersistenceService, private readonly dealAccess: DealAccessService,
    private readonly deals: DealService, private readonly audit: DealAuditService) {}

  private async source(tx: Tx, actor: CatalogActor, id: string, lock: boolean) {
    const scopes = await Promise.all(['leads.view', 'leads.update'].map(code =>
      this.reads.buildLeadVisibilityWhere(actor.sub, actor.userType, code, tx)));
    if (lock) await lockLead(tx, id);
    const row = await tx.lead.findFirst({ where: { id, AND: scopes } });
    if (!row) throw new NotFoundException('Lead not found.');
    return row;
  }

  private async requireUnlinked(tx: Tx, leadId: string) {
    if (await tx.deal.findUnique({ where: { sourceLeadId: leadId }, select: { id: true } }))
      throw new ConflictException('This Lead already has a business conversion.');
  }

  private async draft(tx: Tx, actor: CatalogActor, lead: Lead, input: DealDraftDto) {
    const selection = await this.catalog.resolve(tx, input, actor, lead);
    return { ...input, ...selection, requirements: input.requirements === undefined ? lead.requirementDescription : input.requirements };
  }

  private async leadHistory(tx: Tx, actor: CatalogActor, lead: Lead, after: Lead,
    clientId: string, dealId: string, note: string | undefined, mode: 'draft' | 'existing' | 'reconcile') {
    const reconciling = mode === 'reconcile';
    const event = reconciling ? 'Legacy Lead conversion reconciled' :
      mode === 'existing' ? 'Lead converted by linking an existing Deal' : 'Lead converted with a draft Deal';
    await tx.leadActivity.create({ data: {
      leadId: lead.id, actorId: actor.sub, type: reconciling ? 'NOTE' : 'STATUS_CHANGE',
      title: event, description: note ?? event,
    } });
    await this.leads.audit(tx, { actor }, reconciling ? 'OTHER' : 'UPDATE', lead.id,
      { status: lead.status, serviceOfferingId: lead.serviceOfferingId, offeringPlanId: lead.offeringPlanId },
      { status: after.status, serviceOfferingId: after.serviceOfferingId, offeringPlanId: after.offeringPlanId,
        clientId, dealId, event });
    await this.clientHistory.record(tx, actor, clientId, 'OTHER', 'CLIENT_DEAL_LINK', clientId,
      undefined, { dealId, leadId: lead.id }, { type: 'DEAL_LINK', description: event });
    await this.audit.record(tx, actor, dealId, 'OTHER', event, undefined, { clientId, leadId: lead.id, note },
      reconciling ? 'DEAL_CONVERSION_RECONCILIATION' : 'DEAL');
    return { id: lead.id, status: after.status, convertedAt: after.convertedAt, convertedById: after.convertedById, dealId, clientId };
  }

  private async requireQualified(tx: Tx, actor: CatalogActor, id: string, lock: boolean) {
    const source = await this.source(tx, actor, id, lock);
    await this.requireUnlinked(tx, source.id);
    if (source.status !== 'QUALIFIED' || source.qualificationStatus !== 'QUALIFIED')
      throw new ConflictException('Only a qualified Lead is eligible for business conversion.');
    return source;
  }

  private existingDealWhere(source: Lead, clientId: string): Prisma.DealWhereInput {
    return {
      clientId, deletedAt: null, sourceLeadId: null,
      status: { notIn: excludedCommercialDealStatuses.quotation },
      serviceCategoryId: source.serviceCategoryId ?? undefined,
      serviceOfferingId: source.serviceOfferingId ?? undefined,
      offeringPlanId: source.offeringPlanId ?? undefined,
    };
  }

  private async linkExisting(tx: Tx, actor: CatalogActor, grant: CatalogGrant, source: Lead, clientId: string, dealId: string) {
    const row = await this.dealAccess.row(tx, actor, dealId, p.update, false, true);
    this.dealAccess.destination(grant, row, row.createdById);
    const available = await tx.deal.findFirst({
      where: { id: row.id, ...this.existingDealWhere(source, clientId) }, select: { id: true },
    });
    if (!available) throw new ConflictException('The selected Deal is unavailable for this Lead conversion.');
    return tx.deal.update({ where: { id: row.id }, data: { sourceLeadId: source.id, updatedById: actor.sub } });
  }

  private finishConversion(tx: Tx, actor: CatalogActor, source: Lead, deal: Deal, note: string | undefined, existing: boolean) {
    return tx.lead.update({ where: { id: source.id }, data: {
      status: 'CONVERTED', convertedAt: new Date(), convertedById: actor.sub,
      ...(!existing ? { serviceCategoryId: deal.serviceCategoryId, serviceOfferingId: deal.serviceOfferingId,
        offeringPlanId: deal.offeringPlanId } : {}),
    } }).then(updated => this.leadHistory(tx, actor, source, updated, deal.clientId, deal.id, note, existing ? 'existing' : 'draft'));
  }

  eligibleDeals(actor: CatalogActor, id: string, query: LeadConversionDealsDto) {
    return this.tx.read(async tx => {
      const [grant, view, update, clientGrant] = await Promise.all([
        this.dealAccess.grant(tx, actor, p.convert), this.dealAccess.grant(tx, actor, p.view),
        this.dealAccess.grant(tx, actor, p.update), this.clientAccess.grant(tx, actor, clients.view),
      ]);
      const source = await this.requireQualified(tx, actor, id, false);
      const client = await tx.client.findFirst({
        where: { id: query.clientId, ...active, AND: [this.clientAccess.where(clientGrant)] }, select: { id: true },
      });
      if (!client) throw new NotFoundException('Active Client not found.');
      const where: Prisma.DealWhereInput = {
        ...this.existingDealWhere(source, client.id),
        AND: [this.dealAccess.where(view), this.dealAccess.where(update), this.dealAccess.destinationWhere(grant)],
        OR: query.search ? [{ title: { contains: query.search } }, { code: { contains: query.search } }] : undefined,
      };
      const [items, total] = await Promise.all([tx.deal.findMany({
        where, ...pageArguments(query), select: { id: true, code: true, title: true, status: true },
        orderBy: [{ title: 'asc' }, { id: 'asc' }],
      }), tx.deal.count({ where })]);
      return catalogPage(items, total, query);
    });
  }

  convert(actor: CatalogActor, id: string, dto: BusinessConvertLeadDto) {
    return this.tx.write(async tx => {
      const grant = await this.dealAccess.grant(tx, actor, p.convert);
      const source = await this.requireQualified(tx, actor, id, true);
      if (Boolean(dto.clientId) === Boolean(dto.newClient))
        throw new BadRequestException('Select an existing client or explicitly create one.');
      if (Boolean(dto.existingDealId) === Boolean(dto.deal))
        throw new BadRequestException('Choose an existing Deal or supply draft Deal terms.');
      if (dto.existingDealId) {
        if (!dto.clientId || !dto.note)
          throw new BadRequestException('Select an existing Client and record why the Deal represents this opportunity.');
        const client = await this.deals.requireClient(tx, actor, dto.clientId);
        const deal = await this.linkExisting(tx, actor, grant, source, client.id, dto.existingDealId);
        return this.finishConversion(tx, actor, source, deal, dto.note, true);
      }
      const draft = await this.draft(tx, actor, source, dto.deal!);
      this.dealAccess.destination(grant, draft, actor.sub);
      const client = dto.newClient ? await this.clients.createInTransaction(tx, actor, {
        ...dto.newClient,
        email: dto.newClient.email === undefined && source.email && isEmail(source.email) ? source.email : dto.newClient.email,
        phone: dto.newClient.phone === undefined ? source.normalizedPhone : dto.newClient.phone,
      }, true) : await this.deals.requireClient(tx, actor, dto.clientId!);
      const deal = await this.deals.createInTransaction(tx, actor, client.id, draft, source.id);
      return this.finishConversion(tx, actor, source, deal, dto.note, false);
    }, 'Deal');
  }

  reconcile(actor: CatalogActor, id: string, dto: ReconcileLeadDto) {
    return this.tx.write(async tx => {
      const grant = await this.dealAccess.grant(tx, actor, p.reconcile);
      const source = await this.source(tx, actor, id, true);
      await this.requireUnlinked(tx, id);
      if (source.status !== 'CONVERTED') throw new ConflictException('Choose a legacy converted Lead.');
      if (Boolean(dto.existingDealId) === Boolean(dto.deal))
        throw new BadRequestException('Select an existing deal or supply a draft for the selected client.');
      await this.deals.requireClient(tx, actor, dto.clientId);
      let deal;
      if (dto.existingDealId) {
        const row = await this.dealAccess.row(tx, actor, dto.existingDealId, p.update, false, true);
        this.dealAccess.destination(grant, row, row.createdById);
        if (row.sourceLeadId || row.clientId !== dto.clientId)
          throw new ConflictException('The selected Deal is unavailable for reconciliation.');
        deal = await tx.deal.update({ where: { id: row.id }, data: { sourceLeadId: id, updatedById: actor.sub } });
      } else {
        const draft = await this.draft(tx, actor, source, dto.deal!);
        this.dealAccess.destination(grant, draft, actor.sub);
        deal = await this.deals.createInTransaction(tx, actor, dto.clientId, draft, source.id);
      }
      const fields = ['serviceCategoryId', 'serviceOfferingId', 'offeringPlanId'] as const;
      if (fields.some(field => source[field] !== null && source[field] !== deal[field]))
        throw new ConflictException('Reconciliation must preserve the Lead’s original catalog classification.');
      const updated = await tx.lead.update({ where: { id }, data: {
        serviceCategoryId: deal.serviceCategoryId, serviceOfferingId: deal.serviceOfferingId, offeringPlanId: deal.offeringPlanId,
      } });
      return this.leadHistory(tx, actor, source, updated, dto.clientId, deal.id, dto.note, 'reconcile');
    }, 'Deal');
  }

  suggestions(actor: CatalogActor, id: string, query: DealClientSuggestionsDto) {
    return this.tx.read(async tx => {
      await this.dealAccess.grant(tx, actor, query.reconcile === 'true' ? p.reconcile : p.convert);
      const lead = await this.source(tx, actor, id, false);
      const view = this.clientAccess.where(await this.clientAccess.grant(tx, actor, clients.view));
      const OR: Prisma.ClientWhereInput[] = [{ phone: lead.normalizedPhone }, { alternatePhone: lead.normalizedPhone }];
      if (lead.email) OR.push({ email: lead.email }, { alternateEmail: lead.email });
      const where: Prisma.ClientWhereInput = { ...active, AND: [view], OR };
      return catalogPage(await tx.client.findMany({
        where, ...pageArguments(query), select: { id: true, code: true, displayName: true, type: true },
        orderBy: [{ displayName: 'asc' }, { id: 'asc' }],
      }), await tx.client.count({ where }), query);
    });
  }
}
