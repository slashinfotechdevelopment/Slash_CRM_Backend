import { DealStatus, LeadSource, LeadStatus, OfferingType, QuotationStatus, RecordStatus } from '../../../generated/prisma/enums';
import type { Prisma } from '../../../generated/prisma/client';
import { choice } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import type { InsightAccessService } from '../services/insight-access.service';
import { status, type QueryContext } from '../utils/insight-query.util';

export async function leads(c: QueryContext): Promise<Prisma.LeadWhereInput> {
  const { tx, actor, access, filters: f, personal } = c;
  return { AND: [await (c.salesScope?.lead() ?? access.lead(tx, actor)), {
    assignedToId: personal ? actor.sub : f.employee, departmentId: f.department,
    serviceOffering: f.serviceType ? { type: choice(f.serviceType, Object.values(OfferingType), 'service type') } : undefined,
    serviceCategoryId: f.serviceCategory, serviceOfferingId: f.offering, offeringPlanId: f.plan,
    status: status(f.status, LeadStatus), source: f.leadSource ? choice(f.leadSource, Object.values(LeadSource), 'lead source') : undefined,
  }] };
}
export async function deals(c: QueryContext): Promise<Prisma.DealWhereInput> {
  const { tx, actor, access, filters: f, personal } = c;
  return { AND: [await (c.salesScope?.deal() ?? access.deal(tx, actor)), {
    assignedToId: personal ? actor.sub : f.employee, departmentId: f.department, clientId: f.client,
    serviceOffering: f.serviceType ? { type: choice(f.serviceType, Object.values(OfferingType), 'service type') } : undefined,
    serviceCategoryId: f.serviceCategory, serviceOfferingId: f.offering, offeringPlanId: f.plan,
    status: status(f.status, DealStatus),
    sourceLead: f.leadSource ? { source: choice(f.leadSource, Object.values(LeadSource), 'lead source'),
      AND: [await (c.salesScope?.lead() ?? access.lead(tx, actor))] } : undefined,
  }] };
}
export async function clients(c: QueryContext): Promise<Prisma.ClientWhereInput> {
  return { AND: [await (c.salesScope?.client() ?? c.access.client(c.tx, c.actor)), {
    id: c.filters.client, departmentId: c.filters.department, status: status(c.filters.status, RecordStatus),
  }] };
}
export async function quotes(c: QueryContext): Promise<Prisma.QuotationRevisionWhereInput> {
  const { tx, actor, access, filters: f } = c;
  const items = f.offering || f.plan || f.serviceType || f.serviceCategory ? {
    some: { offeringId: f.offering, planId: f.plan, selected: true,
      offering: f.serviceType || f.serviceCategory ? { categoryId: f.serviceCategory,
        type: status(f.serviceType, OfferingType) } : undefined },
  } : undefined;
  return { current: true, status: status(f.status, QuotationStatus), currency: f.part, items, quotation: {
    AND: [await (c.salesScope?.quote() ?? access.quote(tx, actor)), { clientId: f.client, departmentId: f.department, assignedToId: f.employee }],
  } };
}

export function dashboardSalesScope(access: InsightAccessService, tx: Tx, actor: Actor) {
  let lead: ReturnType<InsightAccessService['lead']> | undefined;
  let deal: ReturnType<InsightAccessService['deal']> | undefined;
  let client: ReturnType<InsightAccessService['client']> | undefined;
  let quote: ReturnType<InsightAccessService['quote']> | undefined;
  return {
    lead: () => lead ??= access.lead(tx, actor),
    deal: () => deal ??= access.deal(tx, actor),
    client: () => client ??= access.client(tx, actor),
    quote: () => quote ??= access.quote(tx, actor),
  };
}
