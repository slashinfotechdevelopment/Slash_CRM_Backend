import { Injectable, NotFoundException } from '@nestjs/common';
import type { Deal, Prisma, Quotation } from '../../../generated/prisma/client';
import { active, ClientAccessService, type Tx } from '../../clients/services/client-access.service';
import { excludedCommercialDealStatuses } from '../../deals/constants/deal-lifecycle.constants';
import { DealAccessService } from '../../deals/services/deal-access.service';
import { DealCommercialService } from '../../deals/services/deal-commercial.service';
import { LeadReadsService } from '../../leads/services/lead-reads.service';
import { bad } from '../../settings/utils/settings-input.util';
import { type Actor, QuotationAccessService } from './quotation-access.service';
import { id, optionalId } from '../utils/quotation-input.util';

export type SourceRefs = Pick<Quotation, 'clientId' | 'leadId' | 'dealId' | 'departmentId' | 'assignedToId' | 'createdById'>;

@Injectable()
export class QuotationSourcesService {
  constructor(private readonly clients: ClientAccessService, private readonly deals: DealAccessService,
    private readonly leads: LeadReadsService, private readonly access: QuotationAccessService,
    private readonly commercial: DealCommercialService) {}

  async source(tx: Tx, actor: Actor, input: Record<string, unknown>) {
    const deal = await this.checkedDeal(tx, actor, optionalId(input.dealId));
    const clientId = id(input.clientId ?? deal?.clientId);
    const client = await this.client(tx, actor, clientId);
    if (deal && clientId !== deal.clientId) bad('Deal client relationship');
    const refs = { clientId, dealId: deal?.id ?? null, leadId: optionalId(input.leadId ?? deal?.sourceLeadId),
      departmentId: id(input.departmentId ?? deal?.departmentId ?? client.departmentId),
      assignedToId: optionalId(input.assignedToId === undefined ? deal?.assignedToId : input.assignedToId), createdById: actor.sub };
    await this.access.destination(tx, actor, refs);
    if (refs.assignedToId) await this.access.employee(tx, refs.departmentId, refs.assignedToId);
    await this.lead(tx, actor, refs, deal, client);
    const dealTerms = deal ? (deal.confirmationSnapshot ?? this.commercial.confirmation(deal)) as Prisma.InputJsonValue : undefined;
    return { refs, deal, client, dealTerms };
  }

  async check(tx: Tx, actor: Actor, refs: SourceRefs) {
    const client = await this.client(tx, actor, refs.clientId);
    const deal = await this.checkedDeal(tx, actor, refs.dealId);
    if (!await tx.department.findFirst({ where: { id: refs.departmentId, ...active }, select: { id: true } }))
      bad('active owning department');
    if (refs.assignedToId) await this.access.employee(tx, refs.departmentId, refs.assignedToId);
    await this.lead(tx, actor, refs, deal, client);
    return client;
  }

  private async client(tx: Tx, actor: Actor, clientId: string) {
    const client = await this.clients.parent(tx, actor, clientId, undefined, 'current', true);
    if (client.status !== 'ACTIVE') throw new NotFoundException('Active Client not found.');
    return client;
  }

  private async checkedDeal(tx: Tx, actor: Actor, dealId: string | null) {
    if (!dealId) return null;
    const deal = await this.deals.row(tx, actor, dealId, undefined, false, true);
    if (excludedCommercialDealStatuses.quotation.includes(deal.status)) bad('eligible Deal');
    return deal;
  }

  private async lead(tx: Tx, actor: Actor, refs: SourceRefs, deal: Deal | null,
    client: { email: string | null; phone: string | null }) {
    if (!refs.leadId) return;
    if (deal?.sourceLeadId && deal.sourceLeadId !== refs.leadId) bad('Deal and Lead relationship');
    const where = await this.leads.buildLeadVisibilityWhere(actor.sub, actor.userType, 'leads.view', tx);
    const lead = await tx.lead.findFirst({ where: { ...where, id: refs.leadId, status: { notIn: ['LOST', 'UNQUALIFIED'] } },
      select: { id: true, email: true, normalizedPhone: true } });
    if (!lead) throw new NotFoundException('Eligible Lead not found.');
    if (deal?.sourceLeadId === lead.id) return;
    const converted = await tx.deal.findUnique({ where: { sourceLeadId: lead.id }, select: { clientId: true, deletedAt: true } });
    if (converted) {
      if (converted.deletedAt || converted.clientId !== refs.clientId) bad('Lead and Client relationship');
      return;
    }
    if (!(client.email && client.email.toLowerCase() === lead.email?.toLowerCase()) &&
        !(client.phone && client.phone.replace(/\D/g, '') === lead.normalizedPhone?.replace(/\D/g, '')))
      bad('Lead and Client relationship');
  }

  async contacts(tx: Tx, clientId: string, contactId: string | null, addressId: string | null) {
    const [contact, address] = await Promise.all([
      contactId ? tx.clientContact.findFirst({ where: { id: contactId, clientId, ...active },
        select: { id: true, name: true, email: true, phone: true, designation: true } }) : null,
      addressId ? tx.clientAddress.findFirst({ where: { id: addressId, clientId, billing: true, ...active },
        select: { id: true, label: true, line1: true, line2: true, city: true, state: true, postalCode: true, country: true } }) : null,
    ]);
    if ((contactId && !contact) || (addressId && !address)) bad('current Client contact or billing address');
    return { contact, address };
  }
}
