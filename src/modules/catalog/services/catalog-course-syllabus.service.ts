import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { AuditAction } from '../../../generated/prisma/enums';
import {
  catalogPermissions as p,
  type CatalogActor,
} from './catalog-access.service';
import { CatalogCoursePlansService } from './catalog-course-plans.service';
import { CatalogCoursesService } from './catalog-courses.service';
import { CatalogPersistenceService } from './catalog-persistence.service';
import type { SyllabusItemDto, UpdateSyllabusItemDto } from '../dto/courses.dto';

type MutableItem = UpdateSyllabusItemDto & {
  updatedById: string;
  deletedAt?: Date | null;
  deletedById?: string | null;
};

import {
  CatalogCourseSyllabusQueriesService,
  type SyllabusScope,
} from './catalog-course-syllabus-queries.service';
@Injectable()
export class CatalogCourseSyllabusService extends CatalogCourseSyllabusQueriesService {
  constructor(
    courses: CatalogCoursesService,
    plans: CatalogCoursePlansService,
    db: CatalogPersistenceService,
  ) {
    super(courses, plans, db);
  }

  create(scope: SyllabusScope, dto: SyllabusItemDto, actor: CatalogActor) {
    return this.db.write(async (tx) => {
      const plan = await this.parents(tx, scope, actor, p.courseSyllabus, {
        write: true,
      });
      if (plan && !plan.syllabusOverride)
        throw new ConflictException('Enable the plan syllabus override first.');
      await this.checkSiblingLimit(tx, scope);
      const data = { ...dto, createdById: actor.sub };
      const result = scope.moduleId
        ? await tx.courseSyllabusTopic.create({
            data: { ...data, moduleId: scope.moduleId },
          })
        : await tx.courseSyllabusModule.create({
            data: { ...data, ...this.moduleWhere(scope) },
          });
      await this.db.history(
        tx,
        actor,
        AuditAction.CREATE,
        this.entity(scope),
        result.id,
        undefined,
        result,
      );
      return result;
    });
  }

  change(
    scope: SyllabusScope,
    id: string,
    actor: CatalogActor,
    action: AuditAction,
    dto: UpdateSyllabusItemDto = {},
  ) {
    return this.db.write(async (tx) => {
      const restoring = action === AuditAction.RESTORE;
      await this.parents(tx, scope, actor, p.courseSyllabus, {
        write: true,
        extra: restoring
          ? p.restore
          : action === AuditAction.DELETE
            ? p.archive
            : undefined,
      });
      const lifecycle = { id, deletedAt: restoring ? { not: null } : null };
      const current = scope.moduleId
        ? await tx.courseSyllabusTopic.findFirst({
            where: { ...lifecycle, moduleId: scope.moduleId },
          })
        : await tx.courseSyllabusModule.findFirst({
            where: { ...lifecycle, ...this.moduleWhere(scope) },
          });
      if (!current) throw new NotFoundException('Syllabus record not found.');
      if (
        action === AuditAction.DELETE &&
        !scope.moduleId &&
        (await tx.courseSyllabusTopic.count({
          where: { moduleId: id, deletedAt: null },
        }))
      )
        throw new ConflictException('Archive dependent syllabus topics first.');
      if (
        action === AuditAction.UPDATE &&
        !Object.values(dto).some((v) => v !== undefined)
      )
        throw new BadRequestException('Provide at least one change.');
      if (restoring) await this.checkSiblingLimit(tx, scope);
      const patch: MutableItem = {
        ...dto,
        updatedById: actor.sub,
        ...(restoring
          ? { deletedAt: null, deletedById: null }
          : action === AuditAction.DELETE
            ? { deletedAt: new Date(), deletedById: actor.sub }
            : {}),
      };
      const result = await this.save(tx, scope, id, patch);
      await this.db.history(
        tx,
        actor,
        action,
        this.entity(scope),
        id,
        current,
        result,
      );
      return result;
    });
  }

  reorder(scope: SyllabusScope, ids: string[], actor: CatalogActor) {
    return this.db.write(async (tx) => {
      await this.parents(tx, scope, actor, p.courseSyllabus, { write: true });
      const active = scope.moduleId
        ? await tx.courseSyllabusTopic.findMany({
            where: { moduleId: scope.moduleId, deletedAt: null },
            orderBy: { position: 'asc' },
            select: { id: true, position: true },
          })
        : await tx.courseSyllabusModule.findMany({
            where: { ...this.moduleWhere(scope), deletedAt: null },
            orderBy: { position: 'asc' },
            select: { id: true, position: true },
          });
      if (!completeSyllabusOrder(active, ids))
        throw new BadRequestException(
          'Provide every active sibling ID exactly once.',
        );
      const moves = ids.flatMap((id, position) =>
        active[position]?.id === id && active[position]?.position === position
          ? []
          : [{ id, position }],
      );
      if (!moves.length) return { ids };
      const table = scope.moduleId
        ? Prisma.sql`course_syllabus_topics`
        : Prisma.sql`course_syllabus_modules`;
      const apply = (staging: boolean) => {
        const positions = moves.map(
          ({ id, position }) =>
            Prisma.sql`WHEN ${id} THEN ${staging ? -position - 1 : position}`,
        );
        return tx.$executeRaw`UPDATE ${table}
          SET position = CASE id ${Prisma.join(positions, ' ')} END,
              updated_at = NOW(3), updated_by_id = ${actor.sub}
          WHERE deleted_at IS NULL AND id IN (${Prisma.join(moves.map(({ id }) => id))})`;
      };
      await apply(true);
      await apply(false);
      await this.db.history(
        tx,
        actor,
        AuditAction.UPDATE,
        this.entity(scope) + '_ORDER',
        scope.moduleId ?? scope.planId ?? scope.courseId,
        { positions: active },
        { positions: ids.map((id, position) => ({ id, position })) },
      );
      return { ids };
    });
  }

  private async checkSiblingLimit(
    tx: Prisma.TransactionClient,
    scope: SyllabusScope,
  ) {
    const count = scope.moduleId
      ? await tx.courseSyllabusTopic.count({
          where: { moduleId: scope.moduleId, deletedAt: null },
        })
      : await tx.courseSyllabusModule.count({
          where: { ...this.moduleWhere(scope), deletedAt: null },
        });
    if (count >= 500)
      throw new ConflictException(
        'Each syllabus collection can contain at most 500 active items.',
      );
  }

  private save(
    tx: Prisma.TransactionClient,
    scope: SyllabusScope,
    id: string,
    data: MutableItem,
  ) {
    return scope.moduleId
      ? tx.courseSyllabusTopic.update({ where: { id }, data })
      : tx.courseSyllabusModule.update({ where: { id }, data });
  }

  private entity(scope: SyllabusScope) {
    return scope.moduleId ? 'COURSE_SYLLABUS_TOPIC' : 'COURSE_SYLLABUS_MODULE';
  }
}

export function completeSyllabusOrder(active: { id: string }[], ids: string[]) {
  const actual = new Set(active.map((x) => x.id));
  return (
    ids.length === actual.size &&
    new Set(ids).size === ids.length &&
    ids.every((id) => actual.has(id))
  );
}
