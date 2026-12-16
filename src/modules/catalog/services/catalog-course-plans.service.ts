import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { Prisma, type OfferingPlan } from '../../../generated/prisma/client';
import { AuditAction, CatalogStatus } from '../../../generated/prisma/enums';
import {
  catalogPermissions as p,
  type CatalogActor,
} from './catalog-access.service';
import { CatalogCoursesService } from './catalog-courses.service';
import { CatalogCodeService } from './catalog-code.service';
import { CatalogPersistenceService } from './catalog-persistence.service';
import { coursePricing } from '../utils/course-pricing.util';
import type {
  CreateInternshipPlanDto,
  UpdateInternshipPlanDto,
} from '../dto/internships.dto';
import type { CreateCoursePlanDto } from '../dto/courses.dto';
import { validateInternshipFinancials } from '../utils/internship-financials.util';
import { activeCatalogParent } from './catalog-offering-records.service';

import { CatalogCoursePlanQueriesService, type PlanParent } from './catalog-course-plan-queries.service';
export class CatalogProgramPlansService extends CatalogCoursePlanQueriesService {
  constructor(
    courses: PlanParent,
    db: CatalogPersistenceService,
    codes: CatalogCodeService,
    internship = false,
  ) {
    super(courses, db, codes, internship);
  }

  private get permission() { return this.internship ? p.internshipPlans : p.coursePlans; }
  private get entity() { return this.internship ? 'INTERNSHIP_PLAN' : 'COURSE_PLAN'; }

  create(courseId: string, dto: CreateCoursePlanDto | CreateInternshipPlanDto, actor: CatalogActor) {
    return this.db.write(async (tx) => {
      const { course } = await this.courses.parent(
        tx,
        courseId,
        actor,
        this.permission,
        { write: true },
      );
      const data = this.dates(dto);
      this.validate(dto);
      const plan = await tx.offeringPlan.create({
        data: {
          ...data,
          title: dto.title,
          durationValue: dto.durationValue,
          durationUnit: dto.durationUnit,
          mode: dto.mode,
          currency: dto.currency,
          fee: dto.fee,
          code: await this.codes.nextCode(tx, 'PLN'),
          offeringId: courseId,
          createdById: actor.sub,
          status: CatalogStatus.DRAFT,
        },
      });
      await this.db.history(
        tx,
        actor,
        AuditAction.CREATE,
        this.entity,
        plan.id,
        undefined,
        plan,
      );
      return this.view(plan, course.certificateAvailable);
    });
  }

  update(
    courseId: string,
    id: string,
    dto: UpdateInternshipPlanDto,
    actor: CatalogActor,
  ) {
    return this.db.write(async (tx) => {
      const { course } = await this.courses.parent(
        tx,
        courseId,
        actor,
        this.permission,
        { write: true },
      );
      const current = await this.requirePlan(tx, courseId, id, false);
      const data = this.dates(dto);
      if (!Object.values(dto).some((v) => v !== undefined))
        throw new BadRequestException('Provide at least one change.');
      this.validate({
        ...current,
        ...Object.fromEntries(
          Object.entries(data).filter(([, v]) => v !== undefined),
        ),
      });
      return this.save(
        tx,
        actor,
        course.certificateAvailable,
        current,
        data,
        AuditAction.UPDATE,
      );
    });
  }

  transition(
    courseId: string,
    id: string,
    actor: CatalogActor,
    action: AuditAction,
    status?: CatalogStatus,
  ) {
    return this.db.write(async (tx) => {
      const restoring = action === AuditAction.RESTORE;
      const extra = restoring
        ? p.restore
        : action === AuditAction.DELETE
          ? p.archive
          : undefined;
      const { course } = await this.courses.parent(
        tx,
        courseId,
        actor,
        this.permission,
        { write: true, extra },
      );
      const current = await this.requirePlan(tx, courseId, id, restoring);
      if (status === current.status)
        return this.view(current, course.certificateAvailable);
      if (status === CatalogStatus.DRAFT)
        throw new BadRequestException('A plan cannot return to draft.');
      if (status === CatalogStatus.ACTIVE || restoring) this.validate(current);
      if (this.internship && (status === CatalogStatus.ACTIVE || restoring)) {
        const [category, department] = await Promise.all([
          tx.serviceCategory.findFirst({ where: { id: course.categoryId, ...activeCatalogParent }, select: { id: true } }),
          tx.department.findFirst({ where: { id: course.departmentId, ...activeCatalogParent }, select: { id: true } }),
        ]);
        if (!category || !department) throw new ConflictException('The internship category and department must be active.');
      }
      if (
        !this.internship && action === AuditAction.DELETE &&
        (await tx.courseSyllabusModule.count({
          where: { courseId, planId: id, deletedAt: null },
        }))
      )
        throw new ConflictException(
          'Archive dependent syllabus modules first.',
        );
      const data = restoring
        ? { deletedAt: null, deletedById: null }
        : action === AuditAction.DELETE
          ? { deletedAt: new Date(), deletedById: actor.sub }
          : { status };
      return this.save(
        tx,
        actor,
        course.certificateAvailable,
        current,
        data,
        action,
      );
    });
  }

  private dates(dto: UpdateInternshipPlanDto) {
    const date = (value?: string | null) =>
      value == null ? value : new Date(value + 'T00:00:00Z');
    return {
      ...dto,
      startDate: date(dto.startDate),
      endDate: date(dto.endDate),
    };
  }

  private validate(
    terms: Parameters<typeof coursePricing>[0] & {
      durationValue: number;
      financialType?: OfferingPlan['financialType'];
      stipendAmount?: string | Prisma.Decimal | null;
      stipendFrequency?: OfferingPlan['stipendFrequency'];
      startDate?: Date | string | null;
      endDate?: Date | string | null;
    },
  ) {
    coursePricing(terms);
    if (this.internship) validateInternshipFinancials(terms);
    if (!Number.isInteger(terms.durationValue) || terms.durationValue < 1)
      throw new BadRequestException('Duration must be a positive integer.');
    if (
      terms.startDate &&
      terms.endDate &&
      new Date(terms.startDate) > new Date(terms.endDate)
    )
      throw new BadRequestException('Plan end date cannot precede start date.');
  }

  private async save(
    tx: Prisma.TransactionClient,
    actor: CatalogActor,
    certificate: boolean,
    current: OfferingPlan,
    data: Prisma.OfferingPlanUncheckedUpdateInput,
    action: AuditAction,
  ) {
    const plan = await tx.offeringPlan.update({
      where: { id: current.id },
      data: { ...data, updatedById: actor.sub },
    });
    await this.db.history(
      tx,
      actor,
      action,
      this.entity,
      plan.id,
      current,
      plan,
    );
    return this.view(plan, certificate);
  }
}

@Injectable()
export class CatalogCoursePlansService extends CatalogProgramPlansService {
  constructor(courses: CatalogCoursesService, db: CatalogPersistenceService, codes: CatalogCodeService) { super(courses, db, codes); }
}
