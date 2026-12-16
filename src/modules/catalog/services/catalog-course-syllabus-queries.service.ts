import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { AuditAction } from '../../../generated/prisma/enums';
import {
  catalogPermissions as p,
  type CatalogActor,
} from './catalog-access.service';
import { CatalogCoursePlansService } from './catalog-course-plans.service';
import { CatalogCoursesService } from './catalog-courses.service';
import {
  catalogPage,
  CatalogPersistenceService,
} from './catalog-persistence.service';
import type { CatalogPageDto } from '../dto/catalog.dto';

export interface SyllabusScope {
  courseId: string;
  planId?: string;
  moduleId?: string;
}

export class CatalogCourseSyllabusQueriesService {
  constructor(
    protected readonly courses: CatalogCoursesService,
    protected readonly plans: CatalogCoursePlansService,
    protected readonly db: CatalogPersistenceService,
  ) {}

  protected moduleWhere(scope: SyllabusScope) {
    return { courseId: scope.courseId, planId: scope.planId ?? null };
  }

  protected async parents(
    tx: Prisma.TransactionClient,
    scope: SyllabusScope,
    actor: CatalogActor,
    permission: string,
    options: { write?: boolean; archived?: boolean; extra?: string } = {},
  ) {
    await this.courses.parent(tx, scope.courseId, actor, permission, {
      write: options.write,
      allowArchivedParent: options.archived,
      extra: options.extra,
    });
    const plan = scope.planId
      ? await this.plans.requirePlan(
          tx,
          scope.courseId,
          scope.planId,
          options.archived ? undefined : false,
        )
      : undefined;
    if (scope.moduleId) {
      const module = await tx.courseSyllabusModule.findFirst({
        where: {
          id: scope.moduleId,
          ...this.moduleWhere(scope),
          deletedAt: options.archived ? undefined : null,
        },
      });
      if (!module) throw new NotFoundException('Syllabus module not found.');
    }
    return plan;
  }

  effective(courseId: string, planId: string, actor: CatalogActor) {
    return this.db.read(async (tx) => {
      const plan = await this.parents(tx, { courseId, planId }, actor, p.view);
      const override = plan?.syllabusOverride ?? false;
      const modules = await tx.courseSyllabusModule.findMany({
        where: { courseId, planId: override ? planId : null, deletedAt: null },
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
        include: {
          topics: {
            where: { deletedAt: null },
            orderBy: [{ position: 'asc' }, { id: 'asc' }],
          },
        },
      });
      return { source: override ? 'PLAN' : 'COURSE', modules };
    });
  }

  override(
    courseId: string,
    planId: string,
    enabled: boolean,
    actor: CatalogActor,
  ) {
    return this.db.write(async (tx) => {
      const plan = await this.parents(
        tx,
        { courseId, planId },
        actor,
        p.courseSyllabus,
        { write: true },
      );
      if (!plan) throw new NotFoundException('Course plan not found.');
      if (plan.syllabusOverride === enabled) return plan;
      const updated = await tx.offeringPlan.update({
        where: { id: planId },
        data: { syllabusOverride: enabled, updatedById: actor.sub },
      });
      await this.db.history(
        tx,
        actor,
        AuditAction.UPDATE,
        'COURSE_PLAN_SYLLABUS',
        planId,
        { enabled: plan.syllabusOverride },
        { enabled },
      );
      return updated;
    });
  }

  list(
    scope: SyllabusScope,
    query: CatalogPageDto,
    actor: CatalogActor,
    archived = false,
  ) {
    return this.db.read(async (tx) => {
      await this.parents(tx, scope, actor, p.view, {
        archived,
        extra: archived ? p.archivedView : undefined,
      });
      const base = {
        deletedAt: archived ? { not: null } : null,
        title: query.search ? { contains: query.search } : undefined,
      };
      const paging = {
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ position: 'asc' as const }, { id: 'asc' as const }],
      };
      if (scope.moduleId) {
        const where = { ...base, moduleId: scope.moduleId };
        return catalogPage(
          await tx.courseSyllabusTopic.findMany({ where, ...paging }),
          await tx.courseSyllabusTopic.count({ where }),
          query,
        );
      }
      const where = { ...base, ...this.moduleWhere(scope) };
      return catalogPage(
        await tx.courseSyllabusModule.findMany({ where, ...paging }),
        await tx.courseSyllabusModule.count({ where }),
        query,
      );
    });
  }

  detail(
    scope: SyllabusScope,
    id: string,
    actor: CatalogActor,
    archived = false,
  ) {
    return this.db.read(async (tx) => {
      await this.parents(tx, scope, actor, p.view, {
        archived,
        extra: archived ? p.archivedView : undefined,
      });
      const where = { id, deletedAt: archived ? { not: null } : null };
      const record = scope.moduleId
        ? await tx.courseSyllabusTopic.findFirst({
            where: { ...where, moduleId: scope.moduleId },
          })
        : await tx.courseSyllabusModule.findFirst({
            where: { ...where, ...this.moduleWhere(scope) },
          });
      if (!record) throw new NotFoundException('Syllabus record not found.');
      return record;
    });
  }
}
