import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { AuditAction, CatalogStatus } from '../../../generated/prisma/enums';
import {
  CatalogAccessService,
  catalogPermissions as p,
  type CatalogActor,
} from './catalog-access.service';
import { CatalogCodeService } from './catalog-code.service';
import { CatalogOfferingsService } from './catalog-offerings.service';
import { CatalogPersistenceService } from './catalog-persistence.service';
import type { CreateCourseDto, UpdateCourseDto } from '../dto/courses.dto';
import type { CreateInternshipDto, UpdateInternshipDto } from '../dto/internships.dto';
import { programFields, validateProgramDetails } from '../utils/catalog-program-fields.util';

import { CatalogProgramQueries, type ProgramKind } from './catalog-course-queries.service';

type CreateProgram<K> = K extends 'course' ? CreateCourseDto : CreateInternshipDto;
type UpdateProgram<K> = K extends 'course' ? UpdateCourseDto : UpdateInternshipDto;

export class CatalogProgramsService<K extends ProgramKind> extends CatalogProgramQueries<K> {
  constructor(
    db: CatalogPersistenceService,
    access: CatalogAccessService,
    private readonly codes: CatalogCodeService,
    private readonly offerings: CatalogOfferingsService,
    kind: K,
  ) {
    super(db, access, kind);
  }

  private get permission() {
    return this.kind === 'course' ? p.courses : p.internships;
  }

  create(dto: CreateProgram<K>, actor: CatalogActor) {
    return this.db.write(async (tx) => {
      const { grant } = await this.scope(tx, actor, this.permission);
      this.access.assertDepartment(grant, dto.departmentId);
      await this.offerings.checkParents(
        tx,
        dto.categoryId,
        dto.departmentId,
        true,
      );
      const { technologyIds = [], ...input } = dto;
      await this.offerings.checkTechnologies(tx, technologyIds);
      const { shared, detail } = programFields(this.kind, input);
      const created = await tx.serviceOffering.create({
        data: {
          ...shared,
          categoryId: dto.categoryId,
          departmentId: dto.departmentId,
          title: dto.title,
          type: this.programType,
          status: CatalogStatus.DRAFT,
          code: await this.codes.nextCode(tx, this.kind === 'course' ? 'CRS' : 'INT'),
          createdById: actor.sub,
        },
      });
      const data = { ...detail, offeringId: created.id };
      if (this.kind === 'course') await tx.courseDetail.create({ data: data as Prisma.CourseDetailUncheckedCreateInput });
      else await tx.internshipDetail.create({ data: data as Prisma.InternshipDetailUncheckedCreateInput });
      if (technologyIds.length)
        await tx.offeringTechnology.createMany({
          data: technologyIds.map((technologyId) => ({
            offeringId: created.id,
            technologyId,
          })),
        });
      const result = await tx.serviceOffering.findUniqueOrThrow({
        where: { id: created.id },
        include: this.relationInclude,
      });
      await this.db.history(
        tx,
        actor,
        AuditAction.CREATE,
        this.programType,
        created.id,
        undefined,
        result,
      );
      return result;
    });
  }

  update(id: string, dto: UpdateProgram<K>, actor: CatalogActor) {
    return this.db.write(async (tx) => {
      const { course, grant } = await this.parent(tx, id, actor, this.permission, {
        write: true,
      });
      if (!Object.values(dto).some((value) => value !== undefined))
        throw new BadRequestException('Provide at least one change.');
      const department =
        dto.departmentId !== undefined &&
        dto.departmentId !== course.departmentId
          ? dto.departmentId
          : undefined;
      if (department) this.access.assertDepartment(grant, department);
      const category =
        dto.categoryId !== undefined && dto.categoryId !== course.categoryId
          ? dto.categoryId
          : undefined;
      await this.offerings.checkParents(tx, category, department, true);
      const { shared, detail } = programFields(this.kind, dto);
      if (course.status === CatalogStatus.ACTIVE)
        validateProgramDetails(this.kind, {
          ...course[this.kind]!,
          ...Object.fromEntries(
            Object.entries(detail).filter(([, v]) => v !== undefined),
          ),
        });
      if (Object.values(detail).some((v) => v !== undefined)) {
        const where = { offeringId: id };
        if (this.kind === 'course') await tx.courseDetail.update({ where, data: detail as Prisma.CourseDetailUncheckedUpdateInput });
        else await tx.internshipDetail.update({ where, data: detail as Prisma.InternshipDetailUncheckedUpdateInput });
      }
      const updated = await tx.serviceOffering.update({
        where: { id },
        data: { ...shared, updatedById: actor.sub },
        include: this.relationInclude,
      });
      await this.db.history(
        tx,
        actor,
        AuditAction.UPDATE,
        this.programType,
        id,
        course,
        updated,
      );
      return updated;
    });
  }

  transition(
    id: string,
    actor: CatalogActor,
    action: AuditAction,
    status?: CatalogStatus,
  ) {
    return this.db.write(async (tx) => {
      const restore = action === AuditAction.RESTORE;
      const extra = restore
        ? p.restore
        : action === AuditAction.DELETE
          ? p.archive
          : undefined;
      const { course, grant, second } = await this.parent(
        tx,
        id,
        actor,
        this.permission,
        { archived: restore, write: true, extra },
      );
      if (status === course.status) return course;
      if (status === CatalogStatus.DRAFT)
        throw new BadRequestException(this.programName + ' cannot return to draft.');
      if (status === CatalogStatus.ACTIVE) {
        await this.offerings.checkParents(
          tx,
          course.categoryId,
          course.departmentId,
          true,
        );
        validateProgramDetails(this.kind, course[this.kind]!);
      }
      if (restore) {
        this.access.assertDepartment(grant, course.departmentId);
        if (second) this.access.assertDepartment(second, course.departmentId);
        await this.offerings.checkParents(
          tx,
          course.categoryId,
          course.departmentId,
          false,
        );
      }
      if (action === AuditAction.DELETE) {
        const plans = await tx.offeringPlan.count({
          where: { offeringId: id, deletedAt: null },
        });
        const modules = this.kind === 'course' && await tx.courseSyllabusModule.count({
          where: { courseId: id, deletedAt: null },
        });
        if (plans || modules)
          throw new ConflictException(
            this.kind === 'course' ? 'Archive dependent plans and syllabus modules first.' : 'Archive dependent plans first.',
          );
      }
      const data = restore
        ? { deletedAt: null, deletedById: null }
        : action === AuditAction.DELETE
          ? { deletedAt: new Date(), deletedById: actor.sub }
          : { status };
      const result = await tx.serviceOffering.update({
        where: { id },
        data: { ...data, updatedById: actor.sub },
        include: this.relationInclude,
      });
      await this.db.history(tx, actor, action, this.programType, id, course, result);
      return result;
    });
  }

}
