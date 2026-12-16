import { NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { CatalogStatus } from '../../../generated/prisma/enums';
import {
  catalogPermissions,
  type CatalogActor,
} from './catalog-access.service';
import { catalogPage } from './catalog-persistence.service';
import type { CatalogPageDto, OfferingQueryDto } from '../dto/catalog.dto';

import {
  activeCatalogParent,
  CatalogOfferingRecordsService,
  development,
  offeringRelations,
} from './catalog-offering-records.service';

export class CatalogOfferingQueriesService extends CatalogOfferingRecordsService {
  private async viewWhere(
    tx: Prisma.TransactionClient,
    actor: CatalogActor,
    archived: boolean,
  ) {
    const view = await this.access.resolve(tx, actor, catalogPermissions.view);
    const extra = archived
      ? await this.access.resolve(tx, actor, catalogPermissions.archivedView)
      : undefined;
    return {
      ...development,
      deletedAt: archived ? { not: null } : null,
      ...(archived
        ? {}
        : { category: { deletedAt: null }, department: { deletedAt: null } }),
      AND: extra
        ? [this.access.offeringWhere(view), this.access.offeringWhere(extra)]
        : [this.access.offeringWhere(view)],
    } satisfies Prisma.ServiceOfferingWhereInput;
  }

  list(query: OfferingQueryDto, actor: CatalogActor, archived: boolean) {
    return this.db.read(async (tx) => {
      const where: Prisma.ServiceOfferingWhereInput = {
        ...(await this.viewWhere(tx, actor, archived)),
        status: query.status,
        categoryId: query.categoryId,
        departmentId: query.departmentId,
        technologies: query.technologyId
          ? {
              some: {
                technologyId: query.technologyId,
                removedAt: null,
                technology: { deletedAt: null },
              },
            }
          : undefined,
        OR: query.search
          ? [
              { title: { contains: query.search } },
              { code: { contains: query.search } },
            ]
          : undefined,
      };
      const sortBy = query.sortBy === 'label' ? 'title' : query.sortBy;
      const items = await tx.serviceOffering.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ [sortBy]: query.sortOrder }, { id: 'asc' }],
        include: offeringRelations,
      });
      return catalogPage(
        items,
        await tx.serviceOffering.count({ where }),
        query,
      );
    });
  }

  detail(id: string, actor: CatalogActor, archived: boolean) {
    return this.db.read(async (tx) => {
      const record = await tx.serviceOffering.findFirst({
        where: { id, ...(await this.viewWhere(tx, actor, archived)) },
        include: offeringRelations,
      });
      if (!record)
        throw new NotFoundException('Development offering not found.');
      return record;
    });
  }

  lookup(query: CatalogPageDto, actor: CatalogActor) {
    return this.db.read(async (tx) => {
      const grant = await this.access.resolve(
        tx,
        actor,
        catalogPermissions.select,
      );
      const where: Prisma.ServiceOfferingWhereInput = {
        ...development,
        status: CatalogStatus.ACTIVE,
        deletedAt: null,
        category: activeCatalogParent,
        department: activeCatalogParent,
        AND: [this.access.offeringWhere(grant)],
        OR: query.search
          ? [
              { title: { contains: query.search } },
              { code: { contains: query.search } },
            ]
          : undefined,
      };
      const items = await tx.serviceOffering.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ displayOrder: 'asc' }, { title: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          code: true,
          title: true,
          type: true,
          categoryId: true,
          departmentId: true,
        },
      });
      return catalogPage(
        items,
        await tx.serviceOffering.count({ where }),
        query,
      );
    });
  }

  departments(query: CatalogPageDto, actor: CatalogActor) {
    return this.db.read(async (tx) => {
      const grant = await this.access.resolve(
        tx,
        actor,
        catalogPermissions.select,
      );
      const where: Prisma.DepartmentWhereInput = {
        ...activeCatalogParent,
        AND: [this.access.departmentWhere(grant)],
        OR: query.search
          ? [
              { name: { contains: query.search } },
              { code: { contains: query.search } },
            ]
          : undefined,
      };
      const items = await tx.department.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: { id: true, code: true, name: true },
      });
      return catalogPage(items, await tx.department.count({ where }), query);
    });
  }
}
