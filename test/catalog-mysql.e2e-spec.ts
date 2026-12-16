import { randomUUID } from 'node:crypto';
import {
  CatalogStatus,
  DataScope,
  PermissionEffect,
  PricingModel,
  RecordStatus,
} from '../src/generated/prisma/enums';
import { catalogPermissions } from '../src/modules/catalog/services/catalog-access.service';
import {
  CatalogMaster,
  OfferingQueryDto,
} from '../src/modules/catalog/dto/catalog.dto';

import { createCatalogMysqlFixture } from './catalog-mysql-fixture';

const isolatedUrl = process.env.SLASH_CATALOG_TEST_DATABASE_URL;
const isolatedSuite = isolatedUrl ? describe : describe.skip;

isolatedSuite('Phase 8.1 catalog against isolated MySQL', () => {
  const run = randomUUID().slice(0, 8).toUpperCase();
  let fixture: Awaited<ReturnType<typeof createCatalogMysqlFixture>>;

  beforeAll(async () => {
    fixture = await createCatalogMysqlFixture(isolatedUrl!, run);
  });

  afterAll(async () => {
    await fixture?.client.$disconnect();
  });

  it('allocates unique codes under contention and retains mappings and lifecycle history', async () => {
    const { client, masters, offerings, actor, departmentId } = fixture;
    const category = await masters.create(
      CatalogMaster.Categories,
      { code: 'CAT-' + run, name: 'Development' },
      actor,
    );
    const technology = await masters.create(
      CatalogMaster.Technologies,
      { code: 'TECH-' + run, name: 'JavaScript' },
      actor,
    );
    const results = await Promise.all(
      Array.from({ length: 4 }, (_, index) =>
        offerings.create(
          {
            title: run + ' development ' + index,
            categoryId: category.id,
            departmentId,
            pricingModel: PricingModel.CUSTOM_QUOTE,
            technologyIds: [technology.id],
          },
          actor,
        ),
      ),
    );
    expect(new Set(results.map(({ code }) => code)).size).toBe(results.length);
    await expect(
      masters.archive(CatalogMaster.Categories, category.id, actor),
    ).rejects.toHaveProperty('status', 409);

    const first = results[0];
    await offerings.status(first.id, CatalogStatus.ACTIVE, actor);
    await offerings.mapTechnologies(first.id, [], actor);
    expect(
      await client.offeringTechnology.findFirst({
        where: { offeringId: first.id },
      }),
    ).toMatchObject({ removedAt: expect.any(Date) });
    await offerings.archive(first.id, actor);
    expect(await offerings.detail(first.id, actor, true)).toMatchObject({
      status: CatalogStatus.ACTIVE,
      deletedById: actor.sub,
    });
    const query = Object.assign(new OfferingQueryDto(), {
      search: run,
      limit: 2,
    });
    expect(await offerings.list(query, actor, false)).toMatchObject({
      items: expect.any(Array),
      pagination: { total: 3 },
    });
    expect(await offerings.list(query, actor, true)).toMatchObject({
      items: [{ id: first.id }],
      pagination: { total: 1 },
    });
    expect(
      await client.auditLog.findFirst({
        where: { entityId: first.id, module: 'catalog', action: 'UPDATE' },
      }),
    ).toMatchObject({
      oldValues: { technologyIds: [technology.id] },
      newValues: { technologyIds: [] },
    });
    await offerings.restore(first.id, actor);
    expect(
      await client.auditLog.count({
        where: { entityId: first.id, module: 'catalog' },
      }),
    ).toBe(5);
  });

  it('rolls back a write when mandatory history fails', async () => {
    const { client, audit, masters, actor } = fixture;
    const code = 'AUD-' + run;
    const fail = jest
      .spyOn(audit, 'sanitizeData')
      .mockImplementationOnce(() => {
        throw new Error('History rejected');
      });
    try {
      await expect(
        masters.create(
          CatalogMaster.Categories,
          { code, name: 'Rollback sample' },
          actor,
        ),
      ).rejects.toThrow('History rejected');
      expect(
        await client.serviceCategory.findUnique({ where: { code } }),
      ).toBeNull();
    } finally {
      fail.mockRestore();
    }
  });

  it('enforces department scope, archive privileges, select-only access and repeated lifecycle requests', async () => {
    const { client, masters, offerings, actor, departmentId } = fixture;
    const category = await masters.create(
      CatalogMaster.Categories,
      { code: 'SCOPE-' + run, name: 'Scope fixture' },
      actor,
    );
    const otherDepartment = await client.department.create({
      data: { name: 'Other department', code: 'OTHER-' + run },
    });
    const draft = {
      title: 'Department fixture',
      categoryId: category.id,
      departmentId,
      pricingModel: PricingModel.CUSTOM_QUOTE,
    };
    const ownDepartment = await offerings.create(draft, actor);
    const outside = await offerings.create(
      { ...draft, departmentId: otherDepartment.id },
      actor,
    );
    await offerings.archive(outside.id, actor);
    await expect(offerings.archive(outside.id, actor)).rejects.toHaveProperty(
      'status',
      404,
    );

    const staff = await client.user.create({
      data: {
        name: 'Scoped employee',
        userCode: 'SCOPED-' + run,
        email: 'scoped-' + run + '@example.invalid',
        userTypeId: (
          await client.userType.findUniqueOrThrow({
            where: { code: 'EMPLOYEE' },
          })
        ).id,
      },
    });
    const scopedActor = { sub: staff.id, userType: 'EMPLOYEE' };
    await client.userDepartment.create({
      data: { userId: staff.id, departmentId },
    });
    for (const code of [catalogPermissions.view, catalogPermissions.select]) {
      const permission = await client.permission.findUniqueOrThrow({
        where: { code },
      });
      await client.userPermission.create({
        data: {
          userId: staff.id,
          permissionId: permission.id,
          effect: PermissionEffect.ALLOW,
          dataScope: DataScope.DEPARTMENT,
        },
      });
    }
    await offerings.status(ownDepartment.id, CatalogStatus.ACTIVE, actor);
    expect(
      await offerings.lookup(
        Object.assign(new OfferingQueryDto(), { search: 'Department fixture' }),
        scopedActor,
      ),
    ).toMatchObject({ items: [{ id: ownDepartment.id }] });
    expect(
      await offerings.detail(ownDepartment.id, scopedActor, false),
    ).toMatchObject({ id: ownDepartment.id });
    await expect(
      offerings.detail(outside.id, scopedActor, true),
    ).rejects.toHaveProperty('status', 403);
    await expect(offerings.create(draft, scopedActor)).rejects.toHaveProperty(
      'status',
      403,
    );
    await offerings.restore(outside.id, actor);
    await expect(offerings.restore(outside.id, actor)).rejects.toHaveProperty(
      'status',
      404,
    );
    await expect(
      offerings.detail(outside.id, scopedActor, false),
    ).rejects.toHaveProperty('status', 404);
  });

  it('applies an explicit DENY even when the user retains other catalog grants', async () => {
    const { client, masters, actor } = fixture;
    const permission = await client.permission.findUniqueOrThrow({
      where: { code: catalogPermissions.technologies },
    });
    await client.userPermission.update({
      where: {
        userId_permissionId: { userId: actor.sub, permissionId: permission.id },
      },
      data: { effect: PermissionEffect.DENY },
    });
    await expect(
      masters.create(
        CatalogMaster.Technologies,
        { code: 'DENY-' + run, name: 'Blocked' },
        actor,
      ),
    ).rejects.toHaveProperty('status', 403);
    expect(
      await client.serviceCategory.findFirst({ where: { code: 'CAT-' + run } }),
    ).toMatchObject({ status: RecordStatus.ACTIVE });
  });
});
