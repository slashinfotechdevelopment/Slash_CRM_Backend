import { AuditService } from '../../../common/audit/audit.service';
import type { PrismaService } from '../../../database/prisma.service';
import { Prisma } from '../../../generated/prisma/client';
import {
  CatalogStatus,
  DataScope,
  DeliveryMode,
  DurationUnit,
  OfferingType,
  TaxTreatment,
} from '../../../generated/prisma/enums';
import { CatalogAccessService } from '../services/catalog-access.service';
import { CatalogCodeService } from '../services/catalog-code.service';
import { CatalogCoursePlansService } from '../services/catalog-course-plans.service';
import { CatalogCourseSyllabusService } from '../services/catalog-course-syllabus.service';
import { CatalogCoursesService } from '../services/catalog-courses.service';
import { CatalogOfferingsService } from '../services/catalog-offerings.service';
import { CatalogPersistenceService } from '../services/catalog-persistence.service';

export const actor = { sub: 'employee', userType: 'EMPLOYEE' };
export const info = {
  offeringId: 'course',
  courseMode: DeliveryMode.HYBRID,
  demoAvailable: false,
};
export const course = {
  id: 'course',
  type: OfferingType.COURSE,
  status: CatalogStatus.DRAFT,
  categoryId: 'cat',
  departmentId: 'dep',
  certificateAvailable: true,
  course: info,
};
export const plan = {
  id: 'plan',
  offeringId: course.id,
  status: CatalogStatus.DRAFT,
  title: 'Basic',
  durationValue: 1,
  durationUnit: DurationUnit.MONTH,
  mode: DeliveryMode.HYBRID,
  currency: 'INR',
  fee: new Prisma.Decimal(1000),
  registrationFee: new Prisma.Decimal(0),
  syllabusOverride: false,
  taxTreatment: TaxTreatment.NONE,
};
export const newCourse = {
  title: 'Typescript',
  categoryId: 'cat',
  departmentId: 'dep',
  courseMode: DeliveryMode.HYBRID,
};
export const newPlan = {
  title: 'Basic',
  durationValue: 1,
  durationUnit: DurationUnit.MONTH,
  mode: DeliveryMode.HYBRID,
  currency: 'INR',
  fee: '1000.00',
};

export function setup() {
  const tx = {
    serviceOffering: {
      findFirst: jest.fn().mockResolvedValue(course),
      findUniqueOrThrow: jest.fn().mockResolvedValue(course),
      findMany: jest.fn().mockResolvedValue([course]),
      count: jest.fn().mockResolvedValue(1),
      create: jest.fn().mockResolvedValue(course),
      update: jest.fn(async ({ data }) => ({ ...course, ...data })),
    },
    offeringTechnology: {
      createMany: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn(),
    },
    courseDetail: { create: jest.fn(), update: jest.fn() },
    serviceCategory: { findFirst: jest.fn().mockResolvedValue({ id: 'cat' }) },
    technologyCategory: { count: jest.fn().mockResolvedValue(1) },
    department: { findFirst: jest.fn().mockResolvedValue({ id: 'dep' }) },
    userPermission: { findFirst: jest.fn().mockResolvedValue(null) },
    rolePermission: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ dataScope: DataScope.DEPARTMENT }]),
    },
    userDepartment: {
      findMany: jest.fn().mockResolvedValue([{ departmentId: 'dep' }]),
    },
    offeringPlan: {
      findFirst: jest.fn().mockResolvedValue(plan),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue(plan),
      update: jest.fn(async ({ data }) => ({ ...plan, ...data })),
    },
    courseSyllabusModule: {
      findFirst: jest.fn().mockResolvedValue({ id: 'm' }),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      update: jest.fn(async ({ where, data }) => ({ ...where, ...data })),
    },
    courseSyllabusTopic: { count: jest.fn().mockResolvedValue(0) },
    businessCodeSequence: {
      findUniqueOrThrow: jest.fn().mockResolvedValue({ lastNumber: 1 }),
    },
    auditLog: { create: jest.fn() },
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn(),
  };
  const transaction = jest.fn((work) => work(tx));
  const prisma = { $transaction: transaction } as unknown as PrismaService;
  const db = new CatalogPersistenceService(prisma, new AuditService(prisma));
  const access = new CatalogAccessService();
  const codes = new CatalogCodeService();
  const offerings = new CatalogOfferingsService(db, access, codes);
  const courses = new CatalogCoursesService(db, access, codes, offerings);
  const plans = new CatalogCoursePlansService(courses, db, codes);
  return {
    tx,
    transaction,
    courses,
    plans,
    offerings,
    syllabus: new CatalogCourseSyllabusService(courses, plans, db),
  };
}
