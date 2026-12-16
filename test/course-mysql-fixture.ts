import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { AuditService } from '../src/common/audit/audit.service';
import type { PrismaService } from '../src/database/prisma.service';
import { PrismaClient } from '../src/generated/prisma/client';
import { CatalogAccessService } from '../src/modules/catalog/services/catalog-access.service';
import { CatalogCodeService } from '../src/modules/catalog/services/catalog-code.service';
import { CatalogCoursesService } from '../src/modules/catalog/services/catalog-courses.service';
import { CatalogCoursePlansService } from '../src/modules/catalog/services/catalog-course-plans.service';
import { CatalogCourseSyllabusService } from '../src/modules/catalog/services/catalog-course-syllabus.service';
import { CatalogOfferingsService } from '../src/modules/catalog/services/catalog-offerings.service';
import { CatalogPersistenceService } from '../src/modules/catalog/services/catalog-persistence.service';

export async function createCourseMysqlFixture(
  urlString: string,
  nonce: string,
) {
  const url = new URL(urlString);
  if (
    url.protocol !== 'mysql:' ||
    !/^\/slash_course_test_[a-z0-9_]+$/i.test(url.pathname)
  )
    throw Error(
      'Supply an explicitly migrated disposable slash_course_test database.',
    );
  const client = new PrismaClient({ adapter: new PrismaMariaDb(urlString) });
  const [target] = await client.$queryRaw<
    { name: string }[]
  >`SELECT DATABASE() AS name`;
  expect(target.name).toBe(url.pathname.slice(1));
  const prisma = client as unknown as PrismaService;
  const audit = new AuditService(prisma);
  const db = new CatalogPersistenceService(prisma, audit);
  const access = new CatalogAccessService();
  const codes = new CatalogCodeService();
  const courses = new CatalogCoursesService(
    db,
    access,
    codes,
    new CatalogOfferingsService(db, access, codes),
  );
  const plans = new CatalogCoursePlansService(courses, db, codes);
  const syllabus = new CatalogCourseSyllabusService(courses, plans, db);
  const type = await client.userType.upsert({
    where: { code: 'EMPLOYEE' },
    update: {},
    create: { code: 'EMPLOYEE', name: 'Employee' },
  });
  const staff = await client.user.create({
    data: {
      userCode: 'COURSE-' + nonce,
      userTypeId: type.id,
      name: 'Isolated course fixture',
      email: nonce + '@example.invalid',
    },
  });
  const actor = { sub: staff.id, userType: 'EMPLOYEE' };
  const actions = [
    'manage_courses',
    'manage_course_plans',
    'manage_course_syllabus',
    'view',
    'select',
    'archive',
    'restore',
    'view_archived',
  ];
  for (const action of actions) {
    const code = 'catalog.' + action;
    const permission = await client.permission.upsert({
      where: { code },
      update: {},
      create: { code, name: code, module: 'catalog', action },
    });
    await client.userPermission.create({
      data: {
        userId: staff.id,
        permissionId: permission.id,
        effect: 'ALLOW',
        dataScope: 'ALL',
      },
    });
  }
  const departmentId = (
    await client.department.create({
      data: { code: 'CO-' + nonce, name: 'Test department' },
    })
  ).id;
  const categoryId = (
    await client.serviceCategory.create({
      data: {
        code: 'CC-' + nonce,
        name: 'Test category',
        createdById: staff.id,
      },
    })
  ).id;
  return {
    client,
    audit,
    courses,
    plans,
    syllabus,
    actor,
    departmentId,
    categoryId,
  };
}
