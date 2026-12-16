import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { AuditService } from '../src/common/audit/audit.service';
import type { PrismaService } from '../src/database/prisma.service';
import { PrismaClient } from '../src/generated/prisma/client';
import { DataScope, PermissionEffect } from '../src/generated/prisma/enums';
import {
  CatalogAccessService,
  catalogPermissions,
} from '../src/modules/catalog/services/catalog-access.service';
import { CatalogCodeService } from '../src/modules/catalog/services/catalog-code.service';
import { CatalogMastersService } from '../src/modules/catalog/services/catalog-masters.service';
import { CatalogOfferingsService } from '../src/modules/catalog/services/catalog-offerings.service';
import { CatalogPersistenceService } from '../src/modules/catalog/services/catalog-persistence.service';
export async function createCatalogMysqlFixture(
  isolatedUrl: string,
  run: string,
) {
  const url = new URL(isolatedUrl);
  if (
    url.protocol !== 'mysql:' ||
    !/^\/slash_catalog_test_[a-z0-9_]+$/i.test(url.pathname)
  ) {
    throw new Error(
      'Use a disposable MySQL database named slash_catalog_test_<suffix>.',
    );
  }
  const client = new PrismaClient({ adapter: new PrismaMariaDb(isolatedUrl) });
  const [identity] = await client.$queryRaw<
    { name: string }[]
  >`SELECT DATABASE() AS name`;
  expect(identity.name).toBe(url.pathname.slice(1));
  const prisma = client as unknown as PrismaService;
  const audit = new AuditService(prisma);
  const access = new CatalogAccessService();
  const db = new CatalogPersistenceService(prisma, audit);
  const masters = new CatalogMastersService(db, access);
  const offerings = new CatalogOfferingsService(
    db,
    access,
    new CatalogCodeService(),
  );

  const employee = await client.userType.upsert({
    where: { code: 'EMPLOYEE' },
    update: {},
    create: { code: 'EMPLOYEE', name: 'Employee' },
  });
  const user = await client.user.create({
    data: {
      userCode: 'CAT-' + run,
      userTypeId: employee.id,
      name: 'Catalog test employee',
      email: run + '@example.invalid',
    },
  });
  const actor = { sub: user.id, userType: employee.code };
  const departmentId = (
    await client.department.create({
      data: { name: 'Catalog fixture', code: 'CAT-' + run },
    })
  ).id;
  for (const code of Object.values(catalogPermissions)) {
    const [module, action] = code.split('.');
    const permission = await client.permission.upsert({
      where: { code },
      update: {},
      create: { code, module, action, name: code },
    });
    await client.userPermission.create({
      data: {
        userId: user.id,
        permissionId: permission.id,
        effect: PermissionEffect.ALLOW,
        dataScope: DataScope.ALL,
      },
    });
  }

  return { client, audit, masters, offerings, actor, departmentId };
}
