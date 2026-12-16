import { createCourseMysqlFixture } from './course-mysql-fixture';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../src/common/audit/audit.service';
import { PrismaClient } from '../src/generated/prisma/client';
import {
  AuditAction,
  DeliveryMode,
  DurationUnit,
} from '../src/generated/prisma/enums';
import { CatalogCoursesService } from '../src/modules/catalog/services/catalog-courses.service';
import { CatalogCoursePlansService } from '../src/modules/catalog/services/catalog-course-plans.service';
import { CatalogCourseSyllabusService } from '../src/modules/catalog/services/catalog-course-syllabus.service';

const isolated = process.env.SLASH_COURSE_TEST_DATABASE_URL;
const suite = isolated ? describe : describe.skip;
suite('Course catalog against isolated MySQL', () => {
  let client: PrismaClient;
  let audit: AuditService;
  let courses: CatalogCoursesService;
  let plans: CatalogCoursePlansService;
  let syllabus: CatalogCourseSyllabusService;
  let actor: { sub: string; userType: string };
  let categoryId: string;
  let departmentId: string;
  const nonce = randomUUID().slice(0, 8);
  const plan = {
    title: 'Basic',
    durationValue: 2,
    durationUnit: DurationUnit.WEEK,
    mode: DeliveryMode.ONLINE,
    currency: 'INR',
    fee: '199.99',
    registrationFee: '25.25',
  };
  const create = () =>
    courses.create(
      {
        title: 'Course ' + nonce,
        categoryId,
        departmentId,
        courseMode: DeliveryMode.ONLINE,
      },
      actor,
    );

  beforeAll(async () => {
    ({
      client,
      audit,
      courses,
      plans,
      syllabus,
      actor,
      departmentId,
      categoryId,
    } = await createCourseMysqlFixture(isolated!, nonce));
  });

  afterAll(async () => {
    await client?.$disconnect();
  });

  it('allocates distinct course and plan codes and persists exact decimal amounts', async () => {
    const named = await Promise.all([create(), create(), create()]);
    expect(new Set(named.map((x) => x.code)).size).toBe(3);
    const parent = named[0];
    const offers = await Promise.all([
      plans.create(parent.id, plan, actor),
      plans.create(
        parent.id,
        {
          ...plan,
          title: 'Advanced',
          discountType: 'PERCENT',
          discountValue: '50',
          taxTreatment: 'EXCLUSIVE',
          taxRate: '18',
        },
        actor,
      ),
    ]);
    expect(new Set(offers.map((x) => x.code)).size).toBe(2);
    expect(
      await client.offeringPlan.findUnique({ where: { id: offers[0].id } }),
    ).toMatchObject({
      fee: expect.objectContaining({}),
      registrationFee: expect.objectContaining({}),
    });
    const persisted = await client.offeringPlan.findUniqueOrThrow({
      where: { id: offers[0].id },
    });
    expect(persisted.fee.toFixed(2)).toBe('199.99');
    expect(persisted.registrationFee.toFixed(2)).toBe('25.25');
    const rounded = await plans.detail(parent.id, offers[1].id, actor);
    expect(rounded.pricing).toMatchObject({
      discountAmount: '100.00',
      taxAmount: '22.54',
      finalPayableAmount: '147.78',
    });
  });

  it('enforces active positions, rejects restore collisions and serializes concurrent reordering', async () => {
    const course = await create();
    const scope = { courseId: course.id };
    const one = await syllabus.create(
      scope,
      { title: 'Module 1', position: 0 },
      actor,
    );
    await expect(
      syllabus.create(scope, { title: 'Duplicate', position: 0 }, actor),
    ).rejects.toHaveProperty('status', 409);
    await syllabus.change(scope, one.id, actor, AuditAction.DELETE);
    const two = await syllabus.create(
      scope,
      { title: 'Module 2', position: 0 },
      actor,
    );
    await expect(
      syllabus.change(scope, one.id, actor, AuditAction.RESTORE),
    ).rejects.toHaveProperty('status', 409);
    const three = await syllabus.create(
      scope,
      { title: 'Module 3', position: 1 },
      actor,
    );
    await Promise.all([
      syllabus.reorder(scope, [three.id, two.id], actor),
      syllabus.reorder(scope, [two.id, three.id], actor),
    ]);
    const records = await client.courseSyllabusModule.findMany({
      where: { courseId: course.id, deletedAt: null },
      orderBy: { position: 'asc' },
    });
    expect(records.map((x) => x.position)).toEqual([0, 1]);
  });

  it.each(['create', 'restore'] as const)(
    'serializes course archival against plan %s',
    async (action) => {
      const course = await create();
      const archived =
        action === 'restore'
          ? await plans.create(course.id, plan, actor)
          : undefined;
      if (archived)
        await plans.transition(
          course.id,
          archived.id,
          actor,
          AuditAction.DELETE,
        );
      const results = await Promise.allSettled([
        courses.transition(course.id, actor, AuditAction.DELETE),
        archived
          ? plans.transition(course.id, archived.id, actor, AuditAction.RESTORE)
          : plans.create(course.id, plan, actor),
      ]);
      expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
      const parent = await client.serviceOffering.findUniqueOrThrow({
        where: { id: course.id },
      });
      expect(
        await client.offeringPlan.count({
          where: { offeringId: course.id, deletedAt: null },
        }),
      ).toBe(parent.deletedAt ? 0 : 1);
    },
  );

  it('rejects a cross-course plan FK and rolls back course creation if history fails', async () => {
    const a = await create(),
      b = await create();
    const other = await plans.create(b.id, plan, actor);
    await expect(
      client.courseSyllabusModule.create({
        data: {
          courseId: a.id,
          planId: other.id,
          title: 'Wrong parent',
          position: 0,
          createdById: actor.sub,
        },
      }),
    ).rejects.toHaveProperty('code', 'P2003');
    const fail = jest
      .spyOn(audit, 'sanitizeData')
      .mockImplementationOnce(() => {
        throw Error('Audit rejected');
      });
    const title = 'Must roll back ' + nonce;
    try {
      await expect(
        courses.create(
          { title, categoryId, departmentId, courseMode: DeliveryMode.ONLINE },
          actor,
        ),
      ).rejects.toThrow('Audit rejected');
      expect(await client.serviceOffering.count({ where: { title } })).toBe(0);
    } finally {
      fail.mockRestore();
    }
  });
  it('serializes plan archival against override module creation', async () => {
    const course = await create();
    const child = await plans.create(course.id, plan, actor);
    await syllabus.override(course.id, child.id, true, actor);
    const results = await Promise.allSettled([
      plans.transition(course.id, child.id, actor, AuditAction.DELETE),
      syllabus.create(
        { courseId: course.id, planId: child.id },
        { title: 'Module', position: 0 },
        actor,
      ),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    const after = await client.offeringPlan.findUniqueOrThrow({
      where: { id: child.id },
    });
    const count = await client.courseSyllabusModule.count({
      where: { planId: child.id, deletedAt: null },
    });
    expect(count).toBe(after.deletedAt ? 0 : 1);
  });

  it('enforces archive visibility, nested course ownership and explicit deny', async () => {
    const course = await create();
    const other = await create();
    const child = await plans.create(course.id, plan, actor);
    await expect(
      plans.detail(other.id, child.id, actor),
    ).rejects.toHaveProperty('status', 404);
    await plans.transition(course.id, child.id, actor, AuditAction.DELETE);
    const archivePermission = await client.permission.findUniqueOrThrow({
      where: { code: 'catalog.view_archived' },
    });
    const key = {
      userId_permissionId: {
        userId: actor.sub,
        permissionId: archivePermission.id,
      },
    };
    await client.userPermission.update({
      where: key,
      data: { effect: 'DENY' },
    });
    try {
      await expect(
        plans.detail(course.id, child.id, actor, true),
      ).rejects.toHaveProperty('status', 403);
      await expect(
        plans.detail(course.id, child.id, actor),
      ).rejects.toHaveProperty('status', 404);
    } finally {
      await client.userPermission.update({
        where: key,
        data: { effect: 'ALLOW' },
      });
    }
    await expect(
      plans.detail(course.id, child.id, actor, true),
    ).resolves.toMatchObject({ id: child.id });
  });
});
