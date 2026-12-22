import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import type { CatalogActor } from '../../catalog/services/catalog-access.service';
import { CatalogPersistenceService, catalogPage } from '../../catalog/services/catalog-persistence.service';
import type { CatalogPageDto } from '../../catalog/dto/catalog.dto';
import { departmentLabel, employeeFilter, userLabel } from '../../clients/services/client-access.service';
import { pageArguments } from '../../clients/services/client.service';
import { LeadReadsService } from '../../leads/services/lead-reads.service';
import { DealAccessService } from './deal-access.service';
import type { DealEmployeeQueryDto, DealListDto } from '../dto/deal.dto';
import { excludedCommercialDealStatuses } from '../constants/deal-lifecycle.constants';
import { dealPermissions as p } from '../constants/deal-permissions.constants';

const client = { id: true, code: true, displayName: true, deletedAt: true } as const;
const offering = { id: true, code: true, title: true, type: true, deletedAt: true } as const;
const listFields = { id: true, code: true, title: true, status: true, currency: true, pricingKind: true,
  customerPayable: true, stipendAmount: true, stipendFrequency: true, deletedAt: true,
  client: { select: client }, serviceOffering: { select: offering }, createdAt: true } as const;

@Injectable()
export class DealReadsService {
  constructor(private readonly db: CatalogPersistenceService, private readonly access: DealAccessService,
    private readonly leads: LeadReadsService) {}

  list(actor: CatalogActor, query: DealListDto, archived: boolean) {
    return this.db.read(async tx => {
      const excluded = query.commercialUse ? excludedCommercialDealStatuses[query.commercialUse] : undefined;
      const grants = [await this.access.grant(tx, actor, p.view)];
      if (archived) grants.push(await this.access.grant(tx, actor, p.archived));
      if (query.sourceLeadId) {
        const visibility = await this.leads.buildLeadVisibilityWhere(actor.sub, actor.userType, 'leads.view', tx);
        if (!await tx.lead.findFirst({ where: { id: query.sourceLeadId, AND: [visibility] }, select: { id: true } }))
          throw new NotFoundException('Lead not found.');
      }
      const where: Prisma.DealWhereInput = {
        AND: grants.map(grant => this.access.where(grant)), deletedAt: archived ? { not: null } : null,
        status: excluded ? { equals: query.status, notIn: excluded } : query.status, clientId: query.clientId, serviceOfferingId: query.serviceOfferingId,
        sourceLeadId: query.sourceLeadId,
        serviceOffering: { type: query.businessType },
        OR: query.search ? [
          { title: { contains: query.search } }, { code: { contains: query.search } },
          { client: { displayName: { contains: query.search } } }, { serviceOffering: { title: { contains: query.search } } },
        ] : undefined,
      };
      return catalogPage(await tx.deal.findMany({
        where, ...pageArguments(query), select: listFields, orderBy: [{ [query.sortBy]: query.sortOrder }, { id: query.sortOrder }],
      }), await tx.deal.count({ where }), query);
    });
  }

  detail(actor: CatalogActor, id: string, archived: boolean) {
    return this.db.read(async tx => {
      await this.access.row(tx, actor, id, p.view, archived);
      const deal = await tx.deal.findUniqueOrThrow({ where: { id }, include: {
        client: { select: client }, serviceOffering: { select: offering }, department: { select: departmentLabel },
        assignedTo: { select: userLabel },
      } });
      let sourceLead: { id: string; leadCode: string } | null = null;
      if (deal.sourceLeadId) {
        try {
          const scope = await this.leads.buildLeadVisibilityWhere(actor.sub, actor.userType, 'leads.view', tx);
          sourceLead = await tx.lead.findFirst({
            where: { id: deal.sourceLeadId, AND: [scope] }, select: { id: true, leadCode: true },
          });
        } catch (error) {
          if (!(error instanceof ForbiddenException)) throw error;
        }
      }
      return { ...deal, sourceLeadId: sourceLead?.id ?? null, sourceLead };
    });
  }

  history(actor: CatalogActor, id: string, query: CatalogPageDto, archived: boolean, audit: boolean) {
    return this.db.read(async tx => {
      await this.access.row(tx, actor, id, p.view, archived);
      const where = { module: 'deals', entityType: 'DEAL', entityId: id };
      const args = { where, ...pageArguments(query), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] } as const;
      if (audit) {
        const auditWhere = { ...where, entityType: { in: ['DEAL', 'DEAL_CONVERSION_RECONCILIATION'] } };
        const rows = await tx.auditLog.findMany({ ...args, where: auditWhere, orderBy: [...args.orderBy], select: {
          id: true, action: true, entityType: true, createdAt: true, actor: { select: userLabel },
        } });
        return catalogPage(rows, await tx.auditLog.count({ where: auditWhere }), query);
      }
      const rows = await tx.activityLog.findMany({ ...args, orderBy: [...args.orderBy], select: {
        id: true, action: true, description: true, createdAt: true, actor: { select: userLabel },
      } });
      return catalogPage(rows, await tx.activityLog.count({ where }), query);
    });
  }

  departments(actor: CatalogActor, query: CatalogPageDto, assigning: boolean) {
    return this.db.read(async tx => {
      const grant = await this.access.grant(tx, actor, assigning ? p.assign : p.create);
      const where: Prisma.DepartmentWhereInput = { AND: [this.access.departments(grant)],
        OR: query.search ? [{ name: { contains: query.search } }, { code: { contains: query.search } }] : undefined };
      return catalogPage(await tx.department.findMany({ where, ...pageArguments(query),
        select: departmentLabel, orderBy: [{ name: 'asc' }, { id: 'asc' }] }), await tx.department.count({ where }), query);
    });
  }

  employees(actor: CatalogActor, query: DealEmployeeQueryDto) {
    return this.db.read(async tx => {
      const grant = await this.access.grant(tx, actor, p.assign);
      const where: Prisma.UserWhereInput = { AND: [employeeFilter(query.departmentId),
        { departments: { some: { departmentId: query.departmentId, department: this.access.departments(grant) } } }],
        OR: query.search ? [{ name: { contains: query.search } }, { userCode: { contains: query.search } }] : undefined };
      return catalogPage(await tx.user.findMany({ where, ...pageArguments(query), select: userLabel,
        orderBy: [{ name: 'asc' }, { id: 'asc' }] }), await tx.user.count({ where }), query);
    });
  }
}
