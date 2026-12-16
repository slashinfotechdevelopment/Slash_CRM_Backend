import { NotFoundException } from '@nestjs/common';
import type { Prisma, ServiceCategory } from '../../../generated/prisma/client';
import { DataScope, RecordStatus } from '../../../generated/prisma/enums';
import {
  CatalogAccessService,
  catalogPermissions,
  type CatalogActor,
} from './catalog-access.service';
import {
  catalogPage,
  CatalogPersistenceService,
} from './catalog-persistence.service';
import {
  CatalogMaster,
  CatalogMasterQueryDto,
  CatalogPageDto,
  CreateCatalogMasterDto,
} from '../dto/catalog.dto';

type MasterWhere = {
  id?: string;
  deletedAt?: null | { not: null };
  status?: RecordStatus;
  name?: { contains: string };
  code?: { contains: string };
  createdById?: string;
  AND?: MasterWhere[];
  OR?: MasterWhere[];
};

export type MasterUpdate = Pick<
  Prisma.ServiceCategoryUncheckedUpdateInput,
  | 'name'
  | 'description'
  | 'displayOrder'
  | 'status'
  | 'deletedAt'
  | 'deletedById'
  | 'updatedById'
>;

interface MasterRecords {
  findMany(args: {
    where: MasterWhere;
    skip: number;
    take: number;
    orderBy: Partial<
      Record<
        'id' | 'code' | 'name' | 'displayOrder' | 'createdAt',
        'asc' | 'desc'
      >
    >[];
  }): PromiseLike<ServiceCategory[]>;
  findFirst(args: { where: MasterWhere }): PromiseLike<ServiceCategory | null>;
  count(args: { where: MasterWhere }): PromiseLike<number>;
  create(args: {
    data: CreateCatalogMasterDto & { createdById: string };
  }): PromiseLike<ServiceCategory>;
  update(args: {
    where: { id: string };
    data: MasterUpdate;
  }): PromiseLike<ServiceCategory>;
}

export class CatalogMasterQueriesService {
  constructor(
    protected readonly db: CatalogPersistenceService,
    protected readonly access: CatalogAccessService,
  ) {}

  protected records(
    tx: Prisma.TransactionClient,
    master: CatalogMaster,
  ): MasterRecords {
    return master === CatalogMaster.Categories
      ? tx.serviceCategory
      : tx.technologyCategory;
  }

  protected entity(master: CatalogMaster) {
    return master === CatalogMaster.Categories
      ? 'SERVICE_CATEGORY'
      : 'TECHNOLOGY_CATEGORY';
  }

  private async viewWhere(
    tx: Prisma.TransactionClient,
    actor: CatalogActor,
    archived: boolean,
  ) {
    const view = await this.access.resolve(tx, actor, catalogPermissions.view);
    const archiveView = archived
      ? await this.access.resolve(tx, actor, catalogPermissions.archivedView)
      : undefined;
    return {
      deletedAt: archived ? { not: null } : null,
      AND: archiveView
        ? [this.access.masterWhere(view), this.access.masterWhere(archiveView)]
        : [this.access.masterWhere(view)],
    } satisfies MasterWhere;
  }

  list(
    master: CatalogMaster,
    query: CatalogMasterQueryDto,
    actor: CatalogActor,
    archived: boolean,
  ) {
    return this.db.read(async (tx) => {
      const where: MasterWhere = {
        ...(await this.viewWhere(tx, actor, archived)),
        status: query.status,
        OR: query.search
          ? [
              { name: { contains: query.search } },
              { code: { contains: query.search } },
            ]
          : undefined,
      };
      const sortBy = query.sortBy === 'label' ? 'name' : query.sortBy;
      const records = this.records(tx, master);
      const items = await records.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ [sortBy]: query.sortOrder }, { id: 'asc' }],
      });
      return catalogPage(items, await records.count({ where }), query);
    });
  }

  detail(
    master: CatalogMaster,
    id: string,
    actor: CatalogActor,
    archived: boolean,
  ) {
    return this.db.read(async (tx) => {
      const record = await this.records(tx, master).findFirst({
        where: { id, ...(await this.viewWhere(tx, actor, archived)) },
      });
      if (!record) throw new NotFoundException('Catalog record not found.');
      return record;
    });
  }

  lookup(master: CatalogMaster, query: CatalogPageDto, actor: CatalogActor) {
    return this.db.read(async (tx) => {
      const grant = await this.access.resolve(
        tx,
        actor,
        catalogPermissions.select,
      );
      const records = this.records(tx, master);
      const where: MasterWhere = {
        deletedAt: null,
        status: RecordStatus.ACTIVE,
        AND: [
          ...(grant.scopes.every((scope) => scope === DataScope.ASSIGNED)
            ? [{ OR: [] }]
            : []),
          ...(query.search
            ? [
                {
                  OR: [
                    { name: { contains: query.search } },
                    { code: { contains: query.search } },
                  ],
                },
              ]
            : []),
        ],
      };
      const items = await records.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      });
      return catalogPage(
        items.map(({ id, code, name }) => ({ id, code, name })),
        await records.count({ where }),
        query,
      );
    });
  }
}
