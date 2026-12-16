import { randomUUID } from 'node:crypto';
import {
  CatalogStatus,
  PricingModel,
  RecordStatus,
} from '../src/generated/prisma/enums';
import { CatalogMaster } from '../src/modules/catalog/dto/catalog.dto';

import { createCatalogMysqlFixture } from './catalog-mysql-fixture';

const isolatedUrl = process.env.SLASH_CATALOG_TEST_DATABASE_URL;
const isolatedSuite = isolatedUrl ? describe : describe.skip;

isolatedSuite('Phase 8.1 catalog dependency integrity in MySQL', () => {
  const run = randomUUID().slice(0, 8).toUpperCase();
  let fixture: Awaited<ReturnType<typeof createCatalogMysqlFixture>>;

  beforeAll(async () => {
    fixture = await createCatalogMysqlFixture(isolatedUrl!, run);
  });

  afterAll(async () => {
    await fixture?.client.$disconnect();
  });

  it.each(['create', 'restore'] as const)(
    'serializes category archive against offering %s',
    async (operation) => {
      const { client, masters, offerings, actor, departmentId } = fixture;
      const category = await masters.create(
        CatalogMaster.Categories,
        {
          code: `RACE-${operation}-${run}`.toUpperCase(),
          name: 'Archive race fixture',
        },
        actor,
      );
      const draft = {
        title: 'Archive race offering',
        categoryId: category.id,
        departmentId,
        pricingModel: PricingModel.CUSTOM_QUOTE,
      };
      const archived =
        operation === 'restore'
          ? await offerings.create(draft, actor)
          : undefined;
      if (archived) await offerings.archive(archived.id, actor);
      const actions = await Promise.allSettled([
        masters.archive(CatalogMaster.Categories, category.id, actor),
        archived
          ? offerings.restore(archived.id, actor)
          : offerings.create(draft, actor),
      ]);
      expect(
        actions.filter((result) => result.status === 'fulfilled'),
      ).toHaveLength(1);
      const loser = actions.find((result) => result.status === 'rejected');
      expect(loser).toMatchObject({
        status: 'rejected',
        reason: { status: 409 },
      });
      const parent = await client.serviceCategory.findUniqueOrThrow({
        where: { id: category.id },
      });
      const liveChildren = await client.serviceOffering.count({
        where: { categoryId: category.id, deletedAt: null },
      });
      expect(liveChildren).toBe(parent.deletedAt ? 0 : 1);
    },
  );

  it('rejects archived technologies, inactive parents and invalid foreign keys', async () => {
    const { client, masters, offerings, actor, departmentId } = fixture;
    const category = await masters.create(
      CatalogMaster.Categories,
      { code: 'SELECT-' + run, name: 'Selection fixture' },
      actor,
    );
    const technology = await masters.create(
      CatalogMaster.Technologies,
      { code: 'BLOCK-' + run, name: 'Archived technology' },
      actor,
    );
    const draft = {
      title: 'Selection fixture',
      categoryId: category.id,
      departmentId,
      pricingModel: PricingModel.CUSTOM_QUOTE,
    };
    await masters.archive(CatalogMaster.Technologies, technology.id, actor);
    await expect(
      offerings.create({ ...draft, technologyIds: [technology.id] }, actor),
    ).rejects.toHaveProperty('status', 400);
    await masters.status(
      CatalogMaster.Categories,
      category.id,
      RecordStatus.INACTIVE,
      actor,
    );
    await expect(offerings.create(draft, actor)).rejects.toHaveProperty(
      'status',
      409,
    );
    await masters.archive(CatalogMaster.Categories, category.id, actor);
    await expect(offerings.create(draft, actor)).rejects.toHaveProperty(
      'status',
      409,
    );
    const inactive = await client.department.create({
      data: {
        name: 'Inactive department',
        code: 'INACTIVE-' + run,
        status: RecordStatus.INACTIVE,
      },
    });
    const good = await masters.create(
      CatalogMaster.Categories,
      { code: 'PARENT-' + run, name: 'Active category' },
      actor,
    );
    await expect(
      offerings.create(
        { ...draft, categoryId: good.id, departmentId: inactive.id },
        actor,
      ),
    ).rejects.toHaveProperty('status', 409);
    await client.department.update({
      where: { id: inactive.id },
      data: { status: RecordStatus.ACTIVE, deletedAt: new Date() },
    });
    await expect(
      offerings.create(
        { ...draft, categoryId: good.id, departmentId: inactive.id },
        actor,
      ),
    ).rejects.toHaveProperty('status', 409);
    await expect(
      client.serviceOffering.create({
        data: {
          ...draft,
          code: 'BAD-FK-' + run,
          departmentId: 'missing-department',
          createdById: actor.sub,
          type: 'DEVELOPMENT',
        },
      }),
    ).rejects.toHaveProperty('code', 'P2003');

    const reserved = await client.serviceOffering.create({
      data: {
        ...draft,
        categoryId: good.id,
        code: 'COURSE-' + run,
        createdById: actor.sub,
        type: 'COURSE',
      },
    });
    await expect(
      offerings.status(reserved.id, CatalogStatus.ACTIVE, actor),
    ).rejects.toHaveProperty('status', 404);
  });
});
