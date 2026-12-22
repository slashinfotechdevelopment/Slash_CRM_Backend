import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import type { Prisma } from '../../../generated/prisma/client';
import { DataScope } from '../../../generated/prisma/enums';
import type { QueryLeadsDto } from '../dto/lead.dto';
import { leadCatalogDetails, leadCatalogResponse, leadCatalogSummary, leadPlanPrice } from './lead-catalog.service';
import { parseKolkataDateBoundary } from '../utils/lead-date.util';

const priority: DataScope[] = ['ALL', 'DEPARTMENT', 'ASSIGNED', 'OWN'];

@Injectable()
export class LeadReadsService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveActorDataScope(actorUserId: string, actorUserType: string, code = 'leads.view',
    tx: Prisma.TransactionClient = this.prisma): Promise<DataScope> {
    if (actorUserType === 'SUPER_ADMIN') return DataScope.ALL;
    if (actorUserType !== 'EMPLOYEE') throw new ForbiddenException('Clients do not have access to CRM Lead Management.');
    const permission = { code, status: 'ACTIVE' } as const;
    const direct = await tx.userPermission.findFirst({
      where: { userId: actorUserId, permission }, select: { effect: true, dataScope: true },
    });
    if (direct?.effect === 'DENY') throw new ForbiddenException('Lead permission denied.');
    const grants = direct?.effect === 'ALLOW' && direct.dataScope ? [direct] : await tx.rolePermission.findMany({
      where: { permission, role: { status: 'ACTIVE', deletedAt: null, users: { some: { userId: actorUserId } } } },
      select: { dataScope: true },
    });
    const scope = priority.find(candidate => grants.some(grant => grant.dataScope === candidate));
    if (!scope) throw new ForbiddenException('Lead permission or data scope is unavailable.');
    return scope;
  }

  async buildLeadVisibilityWhere(actorUserId: string, actorUserType: string, permissionCode = 'leads.view',
    tx: Prisma.TransactionClient = this.prisma): Promise<Prisma.LeadWhereInput> {
    const current = { deletedAt: null };
    const scope = await this.resolveActorDataScope(actorUserId, actorUserType, permissionCode, tx);
    if (scope === 'ALL') return current;
    const ownership = [{ assignedToId: actorUserId }, { createdById: actorUserId }];
    if (scope === 'OWN' || scope === 'ASSIGNED') return { ...current, OR: ownership };
    const memberships = await tx.userDepartment.findMany({
      where: { userId: actorUserId, department: { status: 'ACTIVE', deletedAt: null } }, select: { departmentId: true },
    });
    return { ...current, OR: [...ownership, { departmentId: { in: memberships.map(row => row.departmentId) } }] };
  }

  async findAll(query: QueryLeadsDto, actorUserId: string, actorUserType: string) {
    const visibilityWhere = await this.buildLeadReadWhere(actorUserId, actorUserType, query.archived === 'true');

    const filterAnd: Prisma.LeadWhereInput[] = [visibilityWhere];

    if (query.businessType) filterAnd.push(query.businessType === 'UNCLASSIFIED'
      ? { serviceOfferingId: null } : { serviceOffering: { type: query.businessType } });
    if (query.serviceCategoryId) filterAnd.push({ serviceCategoryId: query.serviceCategoryId });
    if (query.serviceOfferingId) filterAnd.push({ serviceOfferingId: query.serviceOfferingId });
    // Search query (case-insensitive across name, phone, normalizedPhone, email, code, company)
    if (query.search) {
      const search = query.search.trim();
      filterAnd.push({
        OR: [
          { leadCode: { contains: search } },
          { leadName: { contains: search } },
          { phone: { contains: search } },
          { normalizedPhone: { contains: search } },
          { email: { contains: search } },
          { companyName: { contains: search } },
          { location: { contains: search } },
          { serviceCategory: { OR: [{ name: { contains: search } }, { code: { contains: search } }] } },
          { serviceOffering: { OR: [{ title: { contains: search } }, { code: { contains: search } }] } },
          { offeringPlan: { OR: [{ title: { contains: search } }, { code: { contains: search } }] } },
        ],
      });
    }

    if (query.status) {
      filterAnd.push({ status: query.status });
    }

    if (query.priority) {
      filterAnd.push({ priority: query.priority });
    }

    if (query.source) {
      filterAnd.push({ source: query.source });
    }

    if (query.qualificationStatus) {
      filterAnd.push({ qualificationStatus: query.qualificationStatus });
    }

    if (query.pipelineStageId) {
      filterAnd.push({ pipelineStageId: query.pipelineStageId });
    }

    if (query.departmentId) {
      filterAnd.push({ departmentId: query.departmentId });
    }

    if (query.assignedToId) {
      filterAnd.push({ assignedToId: query.assignedToId });
    }

    if (query.unassignedOnly) {
      filterAnd.push({ assignedToId: null });
    }

    if (query.startDate) {
      filterAnd.push({ leadDate: { gte: parseKolkataDateBoundary(query.startDate, false) } });
    }

    if (query.endDate) {
      filterAnd.push({ leadDate: { lte: parseKolkataDateBoundary(query.endDate, true) } });
    }

    if (query.createdStartDate) {
      filterAnd.push({ createdAt: { gte: parseKolkataDateBoundary(query.createdStartDate, false) } });
    }

    if (query.createdEndDate) {
      filterAnd.push({ createdAt: { lte: parseKolkataDateBoundary(query.createdEndDate, true) } });
    }

    const where: Prisma.LeadWhereInput = { AND: filterAnd };

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const sortBy = query.sortBy || 'leadDate';
    const sortOrder = query.sortOrder || 'desc';

    const [items, total] = await Promise.all([
      this.prisma.lead.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ [sortBy]: sortOrder }, { id: sortOrder }],
        include: {
          ...leadCatalogSummary,
          createdBy: { select: { id: true, userCode: true, name: true, email: true } },
          assignedTo: { select: { id: true, userCode: true, name: true, email: true } },
          department: { select: { id: true, code: true, name: true } },
          pipelineStage: { select: { id: true, code: true, name: true, color: true } },
        },
      }),
      this.prisma.lead.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit) || 1;

    return {
      items: items.map(leadCatalogResponse),
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  /**
   * Find single lead by ID with data-scope verification.
   */
  async findOne(id: string, actorUserId: string, actorUserType: string, archived = false) {
    const visibilityWhere = await this.buildLeadReadWhere(actorUserId, actorUserType, archived);

    const lead = await this.prisma.lead.findFirst({
      where: {
        id,
        AND: [visibilityWhere],
      },
      include: {
        ...leadCatalogDetails,
        deal: { select: { id: true } },
        followUps: {
          orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
          include: { assignedTo: { select: { id: true, userCode: true, name: true, email: true } } },
        },
        createdBy: { select: { id: true, userCode: true, name: true, email: true } },
        assignedTo: { select: { id: true, userCode: true, name: true, email: true } },
        assignedBy: { select: { id: true, userCode: true, name: true, email: true } },
        convertedBy: { select: { id: true, userCode: true, name: true, email: true } },
        department: { select: { id: true, code: true, name: true } },
        pipelineStage: { select: { id: true, code: true, name: true, color: true } },
      },
    });

    if (!lead) {
      throw new NotFoundException(`Lead with ID ${id} not found or you lack permission to view it.`);
    }

    const { deal, ...data } = lead;
    let canUpdateBusinessConversion = false;
    if (!archived && !deal && (lead.status === 'QUALIFIED' || lead.status === 'CONVERTED')) {
      try {
        const update = await this.buildLeadVisibilityWhere(actorUserId, actorUserType, 'leads.update');
        canUpdateBusinessConversion = Boolean(await this.prisma.lead.findFirst({
          where: { id, AND: [update] }, select: { id: true },
        }));
      } catch (error) {
        if (!(error instanceof ForbiddenException)) throw error;
      }
    }
    return leadCatalogResponse({ ...data, hasBusinessDeal: Boolean(deal), canUpdateBusinessConversion,
      offeringPlan: lead.offeringPlan && leadPlanPrice(lead.offeringPlan) });
  }

  async buildLeadReadWhere(actorUserId: string, actorUserType: string, archived: boolean): Promise<Prisma.LeadWhereInput> {
    const view = await this.buildLeadVisibilityWhere(actorUserId, actorUserType);
    if (!archived) return view;
    const restore = await this.buildLeadVisibilityWhere(actorUserId, actorUserType, 'leads.restore');
    return {
      deletedAt: { not: null },
      AND: [{ ...view, deletedAt: undefined }, { ...restore, deletedAt: undefined }],
    };
  }
}
