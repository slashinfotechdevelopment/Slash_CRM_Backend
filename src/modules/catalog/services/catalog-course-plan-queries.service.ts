import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma, type OfferingPlan } from '../../../generated/prisma/client';
import { CatalogStatus } from '../../../generated/prisma/enums';
import {
  catalogPermissions as p,
  type CatalogActor,
} from './catalog-access.service';
import { CatalogCodeService } from './catalog-code.service';
import { CatalogCoursesService } from './catalog-courses.service';
import {
  catalogPage,
  CatalogPersistenceService,
} from './catalog-persistence.service';
import { coursePricing } from '../utils/course-pricing.util';
import type { InternshipPlanQueryDto } from '../dto/internships.dto';

export type PlanParent = {
  parent(...args: Parameters<CatalogCoursesService['parent']>): Promise<{
    course: { certificateAvailable: boolean; categoryId: string; departmentId: string };
  }>;
};

export class CatalogCoursePlanQueriesService {
  constructor(
    protected readonly courses: PlanParent,
    protected readonly db: CatalogPersistenceService,
    protected readonly codes: CatalogCodeService,
    protected readonly internship = false,
  ) {}

  async requirePlan(
    tx: Prisma.TransactionClient,
    courseId: string,
    planId: string,
    archived?: boolean,
  ) {
    const plan = await tx.offeringPlan.findFirst({
      where: {
        offeringId: courseId,
        id: planId,
        deletedAt:
          archived === undefined ? undefined : archived ? { not: null } : null,
      },
    });
    if (!plan) throw new NotFoundException('Catalog plan not found.');
    return plan;
  }

  protected view(plan: OfferingPlan, courseCertificate: boolean) {
    const { financialType, stipendAmount, stipendFrequency, ...shared } = plan;
    return {
      ...shared,
      ...(this.internship ? { financialType, stipendAmount: stipendAmount?.toFixed(2) ?? null, stipendFrequency } : {}),
      fee: plan.fee.toFixed(2),
      registrationFee: plan.registrationFee.toFixed(2),
      discountValue:
        plan.discountValue?.toFixed(plan.discountType === 'FIXED' ? 2 : 4) ??
        null,
      taxRate: plan.taxRate?.toFixed(4) ?? null,
      certificateEffective: plan.certificateAvailable ?? courseCertificate,
      pricing: coursePricing(plan),
    };
  }

  list(
    courseId: string,
    query: InternshipPlanQueryDto,
    actor: CatalogActor,
    archived = false,
    lookup = false,
  ) {
    return this.db.read(async (tx) => {
      const { course } = await this.courses.parent(
        tx,
        courseId,
        actor,
        lookup ? p.select : p.view,
        {
          selecting: lookup,
          extra: archived ? p.archivedView : undefined,
          allowArchivedParent: archived,
        },
      );
      if (
        query.minFee !== undefined &&
        query.maxFee !== undefined &&
        new Prisma.Decimal(query.minFee).gt(query.maxFee)
      ) {
        throw new BadRequestException('Minimum fee cannot exceed maximum fee.');
      }
      const where: Prisma.OfferingPlanWhereInput = {
        offeringId: courseId,
        deletedAt: archived ? { not: null } : null,
        status: lookup ? CatalogStatus.ACTIVE : query.status,
        mode: query.mode,
        durationValue: query.durationValue,
        durationUnit: query.durationUnit,
        financialType: this.internship ? query.financialType : undefined,
        fee:
          query.minFee !== undefined || query.maxFee !== undefined
            ? { gte: query.minFee, lte: query.maxFee }
            : undefined,
        OR: query.search
          ? [
              { title: { contains: query.search } },
              { code: { contains: query.search } },
            ]
          : undefined,
      };
      const plans = await tx.offeringPlan.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ [query.sortBy]: query.sortOrder }, { id: 'asc' }],
      });
      const items = plans.map((plan) =>
        this.view(plan, course.certificateAvailable),
      );
      const results = lookup
        ? items.map(
            ({
              id,
              code,
              title,
              durationValue,
              durationUnit,
              mode,
              certificateEffective,
              pricing,
              financialType, stipendAmount, stipendFrequency,
            }) => ({
              id,
              code,
              title,
              durationValue,
              durationUnit,
              mode,
              certificateEffective,
              pricing,
              ...(this.internship ? { financialType, stipendAmount, stipendFrequency } : {}),
            }),
          )
        : items;
      return catalogPage(
        results,
        await tx.offeringPlan.count({ where }),
        query,
      );
    });
  }

  detail(courseId: string, id: string, actor: CatalogActor, archived = false) {
    return this.db.read(async (tx) => {
      const { course } = await this.courses.parent(
        tx,
        courseId,
        actor,
        p.view,
        {
          extra: archived ? p.archivedView : undefined,
          allowArchivedParent: archived,
        },
      );
      return this.view(
        await this.requirePlan(tx, courseId, id, archived),
        course.certificateAvailable,
      );
    });
  }
}
