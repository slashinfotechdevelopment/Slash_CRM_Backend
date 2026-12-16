import { NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { CatalogStatus, OfferingType } from '../../../generated/prisma/enums';
import {
  CatalogAccessService,
  catalogPermissions as p,
  type CatalogActor,
} from './catalog-access.service';
import {
  activeCatalogParent,
  offeringRelations,
} from './catalog-offerings.service';
import {
  catalogPage,
  CatalogPersistenceService,
} from './catalog-persistence.service';
import type { CatalogPageDto } from '../dto/catalog.dto';
import type { CourseQueryDto } from '../dto/courses.dto';

export const courseInclude = {
  ...offeringRelations,
  course: true,
} satisfies Prisma.ServiceOfferingInclude;
export const courseType = { type: OfferingType.COURSE };
export const selectableCourse = {
  ...courseType,
  deletedAt: null,
  status: CatalogStatus.ACTIVE,
  category: activeCatalogParent,
  department: activeCatalogParent,
  course: { isNot: null },
} satisfies Prisma.ServiceOfferingWhereInput;

export type ProgramKind = 'course' | 'internship';
export type ProgramRecord<K extends ProgramKind> = Prisma.ServiceOfferingGetPayload<{ include: typeof offeringRelations }> &
  Pick<Prisma.ServiceOfferingGetPayload<{ include: { course: true; internship: true } }>, K>;

export class CatalogProgramQueries<K extends ProgramKind> {
  constructor(
    protected readonly db: CatalogPersistenceService,
    protected readonly access: CatalogAccessService,
    protected readonly kind: K,
  ) {}

  protected get programType() {
    return this.kind === 'course' ? OfferingType.COURSE : OfferingType.INTERNSHIP;
  }

  protected get relationInclude() {
    return { ...offeringRelations, [this.kind]: true };
  } 

  protected get programName() {
    return this.kind === 'course' ? 'Course' : 'Internship';
  }

  private get selectable() {
    return { ...selectableCourse, type: this.programType, course: undefined, [this.kind]: { isNot: null } };
  }

  async scope(
    tx: Prisma.TransactionClient,
    actor: CatalogActor,
    permission: string,
    extra?: string,
  ) {
    const grant = await this.access.resolve(tx, actor, permission);
    const second = extra
      ? await this.access.resolve(tx, actor, extra)
      : undefined;
    return {
      grant,
      second,
      filters: [
        this.access.offeringWhere(grant),
        ...(second ? [this.access.offeringWhere(second)] : []),
      ],
    };
  }

  async parent(
    tx: Prisma.TransactionClient,
    id: string,
    actor: CatalogActor,
    permission: string,
    options: {
      extra?: string;
      archived?: boolean;
      selecting?: boolean;
      write?: boolean;
      allowArchivedParent?: boolean;
    } = {},
  ) {
    const { grant, second, filters } = await this.scope(
      tx,
      actor,
      permission,
      options.extra,
    );
    if (options.write) {
      await tx.$queryRaw`SELECT id FROM service_offerings WHERE id = ${id} AND type = ${this.programType} FOR UPDATE`;
    }
    const where: Prisma.ServiceOfferingWhereInput = {
      ...(options.selecting ? this.selectable : { type: this.programType }),
      id,
      AND: filters,
      deletedAt: options.allowArchivedParent
        ? undefined
        : options.archived
          ? { not: null }
          : null,
      ...(!options.archived &&
      !options.allowArchivedParent &&
      !options.write &&
      !options.selecting
        ? { category: { deletedAt: null }, department: { deletedAt: null } }
        : {}),
    };
    const course = await tx.serviceOffering.findFirst({
      where,
      include: this.relationInclude,
    }) as ProgramRecord<K> | null;
    if (!course?.[this.kind]) throw new NotFoundException(this.programName + ' not found.');
    return { course, grant, second };
  }

  list(query: CourseQueryDto, actor: CatalogActor, archived: boolean) {
    return this.db.read(async (tx) => {
      const { filters } = await this.scope(
        tx,
        actor,
        p.view,
        archived ? p.archivedView : undefined,
      );
      const where: Prisma.ServiceOfferingWhereInput = {
        type: this.programType,
        deletedAt: archived ? { not: null } : null,
        AND: filters,
        ...(!archived
          ? { category: { deletedAt: null }, department: { deletedAt: null } }
          : {}),
        status: query.status,
        categoryId: query.categoryId,
        departmentId: query.departmentId,
        certificateAvailable: query.certificateAvailable,
        [this.kind]: query.mode
          ? { is: { [this.kind === 'course' ? 'courseMode' : 'mode']: query.mode } }
          : { isNot: null },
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
      const items = await tx.serviceOffering.findMany({
        where,
        include: this.relationInclude,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [
          {
            [query.sortBy === 'label' ? 'title' : query.sortBy]:
              query.sortOrder,
          },
          { id: 'asc' },
        ],
      });
      return catalogPage(
        items,
        await tx.serviceOffering.count({ where }),
        query,
      );
    });
  }

  detail(id: string, actor: CatalogActor, archived: boolean) {
    return this.db.read(
      async (tx) =>
        (
          await this.parent(tx, id, actor, p.view, {
            archived,
            extra: archived ? p.archivedView : undefined,
          })
        ).course,
    );
  }

  lookup(query: CatalogPageDto, actor: CatalogActor) {
    return this.db.read(async (tx) => {
      const { filters } = await this.scope(tx, actor, p.select);
      const where = {
        ...this.selectable,
        AND: filters,
        OR: query.search
          ? [
              { title: { contains: query.search } },
              { code: { contains: query.search } },
            ]
          : undefined,
      } satisfies Prisma.ServiceOfferingWhereInput;
      const items = await tx.serviceOffering.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ displayOrder: 'asc' }, { title: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          code: true,
          title: true,
          categoryId: true,
          departmentId: true,
          certificateAvailable: true,
          [this.kind]: { select: { [this.kind === 'course' ? 'courseMode' : 'mode']: true } },
        },
      });
      return catalogPage(
        items,
        await tx.serviceOffering.count({ where }),
        query,
      );
    });
  }
}

export class CatalogCourseQueriesService extends CatalogProgramQueries<'course'> {
  constructor(db: CatalogPersistenceService, access: CatalogAccessService) {
    super(db, access, 'course');
  }
}
