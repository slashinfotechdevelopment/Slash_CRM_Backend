import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { CatalogAccessService, catalogPermissions, type CatalogActor } from '../../catalog/services/catalog-access.service';
import { catalogPage } from '../../catalog/services/catalog-persistence.service';
import { coursePricing } from '../../catalog/utils/course-pricing.util';
import type { LeadClassificationDto } from '../dto/lead-classification.dto';
import type { LeadCatalogQueryDto } from '../dto/lead-catalog-query.dto';

const active = { deletedAt: null, status: 'ACTIVE' } as const;
const selectable: Prisma.ServiceOfferingWhereInput = {
  ...active, category: active, department: active,
  OR: [{ type: 'DEVELOPMENT' }, { type: 'COURSE', course: { isNot: null } },
    { type: 'INTERNSHIP', internship: { isNot: null } }],
};
const fields = ['serviceCategoryId', 'serviceOfferingId', 'offeringPlanId'] as const;
type Refs = Required<LeadClassificationDto>;
const value = (given: string | null | undefined, previous?: string | null) => given === undefined ? previous ?? null : given;
const publicCodes = (name: string) => (process.env[name] ?? '').split(',').map(code => code.trim()).filter(Boolean);

@Injectable()
export class LeadCatalogService {
  constructor(private readonly access: CatalogAccessService, private readonly prisma: PrismaService) {}

  async resolve(tx: Prisma.TransactionClient, input: LeadClassificationDto, actor: CatalogActor | 'public', old?: Refs): Promise<Refs> {
    if (fields.some(key => input[key] != null && (typeof input[key] !== 'string' || !/^[a-z0-9_-]{1,30}$/i.test(input[key]))))
      throw new BadRequestException('Catalog IDs must contain up to 30 letters, digits, underscores or hyphens.');
    const categoryChanged = input.serviceCategoryId !== undefined && input.serviceCategoryId !== old?.serviceCategoryId;
    const offeringId = value(input.serviceOfferingId, categoryChanged ? undefined : old?.serviceOfferingId);
    const offeringChanged = offeringId !== (old?.serviceOfferingId ?? null);
    const selected = {
      serviceCategoryId: value(input.serviceCategoryId, offeringChanged && offeringId ? undefined : old?.serviceCategoryId),
      serviceOfferingId: offeringId,
      offeringPlanId: value(input.offeringPlanId, offeringChanged ? undefined : old?.offeringPlanId),
    };
    if (fields.every(key => selected[key] === (old?.[key] ?? null))) return selected;
    if (selected.offeringPlanId && !selected.serviceOfferingId)
      throw new BadRequestException('Select an offering before selecting a plan.');
    const unavailable = () => new BadRequestException('The catalog selection is unavailable or belongs to a different parent.');
    if (!selected.serviceCategoryId && !selected.serviceOfferingId) return selected;
    const grant = actor === 'public' ? null : await this.access.resolve(tx, actor, catalogPermissions.select);
    const offeringWhere = grant ? this.access.offeringWhere(grant) : { code: { in: publicCodes('LEAD_PUBLIC_OFFERING_CODES') } };
    if (selected.serviceOfferingId) {
      const offering = await tx.serviceOffering.findFirst({
        where: { id: selected.serviceOfferingId, AND: [selectable, offeringWhere] },
        select: { categoryId: true, type: true },
      });
      if (!offering || (selected.serviceCategoryId && selected.serviceCategoryId !== offering.categoryId)) throw unavailable();
      selected.serviceCategoryId = offering.categoryId;
      if (selected.offeringPlanId) {
        if (offering.type === 'DEVELOPMENT' || !await tx.offeringPlan.findFirst({
          where: { id: selected.offeringPlanId, offeringId: selected.serviceOfferingId, ...active,
            ...(actor === 'public' && { code: { in: publicCodes('LEAD_PUBLIC_PLAN_CODES') } }),
          }, select: { id: true },
        })) throw unavailable();
      }
    } else {
      const viaOfferings = { offerings: { some: { AND: [selectable, offeringWhere] } } };
      const scope = grant ? { OR: [this.access.masterWhere(grant), viaOfferings] } : viaOfferings;
      if (!await tx.serviceCategory.findFirst({
        where: { id: selected.serviceCategoryId!, ...active, AND: [scope] }, select: { id: true },
      })) throw unavailable();
    }
    return selected;
  }

  async categories(query: LeadCatalogQueryDto, actor: CatalogActor) {
    const grant = await this.access.resolve(this.prisma, actor, catalogPermissions.select);
    const viaOfferings = { offerings: { some: { type: query.type, AND: [selectable, this.access.offeringWhere(grant)] } } };
    const scope = query.type ? viaOfferings : { OR: [this.access.masterWhere(grant), viaOfferings] };
    const where: Prisma.ServiceCategoryWhereInput = {
      ...active, AND: [scope],
      OR: query.search ? [{ name: { contains: query.search } }, { code: { contains: query.search } }] : undefined,
    };
    const items = await this.prisma.serviceCategory.findMany({
      where, skip: (query.page - 1) * query.limit, take: query.limit,
      select: { id: true, code: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return catalogPage(items, await this.prisma.serviceCategory.count({ where }), query);
  }

  async offerings(query: LeadCatalogQueryDto, actor: CatalogActor) {
    const grant = await this.access.resolve(this.prisma, actor, catalogPermissions.select);
    const where: Prisma.ServiceOfferingWhereInput = {
      type: query.type, categoryId: query.categoryId, AND: [selectable, this.access.offeringWhere(grant)],
      OR: query.search ? [{ title: { contains: query.search } }, { code: { contains: query.search } }] : undefined,
    };
    const items = await this.prisma.serviceOffering.findMany({
      where, skip: (query.page - 1) * query.limit, take: query.limit,
      select: { id: true, code: true, title: true, type: true, pricingModel: true, startingPrice: true, maximumEstimatedPrice: true,
        priceCurrency: true, estimatedDurationValue: true, estimatedDurationUnit: true },
      orderBy: [{ title: 'asc' }, { id: 'asc' }],
    });
    return catalogPage(items, await this.prisma.serviceOffering.count({ where }), query);
  }
}

const label = { id: true, code: true, status: true, deletedAt: true } as const;
export const leadCatalogSummary = {
  serviceCategory: { select: { ...label, name: true } },
  serviceOffering: { select: { ...label, type: true, title: true } },
  offeringPlan: { select: { ...label, title: true } },
} satisfies Prisma.LeadInclude;

export const leadCatalogDetails = {
  ...leadCatalogSummary,
  serviceOffering: { select: {
    ...label, type: true, title: true, pricingModel: true, startingPrice: true,
    maximumEstimatedPrice: true, priceCurrency: true, estimatedDurationValue: true, estimatedDurationUnit: true,
    technologies: { where: { removedAt: null }, select: { technology: { select: { ...label, name: true } } } },
  } },
  offeringPlan: { select: {
    ...label, title: true, durationValue: true, durationUnit: true, mode: true, fee: true, registrationFee: true,
    currency: true, discountType: true, discountValue: true, taxTreatment: true, taxRate: true, financialType: true,
    stipendAmount: true, stipendFrequency: true,
  } },
} satisfies Prisma.LeadInclude;

export function leadCatalogResponse<T extends { serviceOffering?: { type: string } | null }>(row: T) {
  return { ...row, businessType: row.serviceOffering?.type ?? null };
}

export function leadPlanPrice(plan: NonNullable<Prisma.LeadGetPayload<{ include: typeof leadCatalogDetails }>['offeringPlan']>) {
  return { ...plan, pricing: coursePricing(plan) };
}
