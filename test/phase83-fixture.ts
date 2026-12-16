import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import { PrismaService } from '../src/database/prisma.service';
import { DataScope, MediaScanStatus, PermissionEffect } from '../src/generated/prisma/enums';
import { catalogPermissions } from '../src/modules/catalog/services/catalog-access.service';
import { ClamAvScannerService } from '../src/modules/tasks/storage/services/clamav-scanner.service';
import { createTaskTestUser } from './e2e/session-fixtures';

export async function createPhase83Fixture(corsOrigin?: string) {
  const nonce = randomUUID().slice(0, 8);
  let status: MediaScanStatus = MediaScanStatus.CLEAN;
  let scannerEnabled = true;
  const setScannerEnabled = (enabled: boolean) => { scannerEnabled = enabled; };
  const setScan = (next: MediaScanStatus) => { status = next; };
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ClamAvScannerService).useValue({
      isEnabled: () => scannerEnabled,
      async scanFile(file: string) {
        return { status, latencyMs: 0, scannedSha256: createHash('sha256').update(await readFile(file)).digest('hex') };
      },
    }).compile();
  const app = module.createNestApplication({ logger: false });
  if (corsOrigin) app.enableCors({ origin: corsOrigin });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalInterceptors(new TransformInterceptor());
  app.useGlobalFilters(new HttpExceptionFilter());
  await app.init();
  try {
    const prisma = app.get(PrismaService);
    const [target] = await prisma.$queryRaw<{ name: string }[]>`SELECT DATABASE() AS name`;
    expect(target.name).toMatch(/^slash_(?:legacy|assignment)_test_[a-z0-9_]+$/);
    const department = (suffix: string) => prisma.department.create({
      data: { code: '83-' + suffix + nonce, name: 'Phase 8.3 test ' + suffix },
    });
    const [first, other] = await Promise.all([department('A'), department('B')]);
    const user = (label: string) => createTaskTestUser(prisma, app.get(JwtService), label, 'EMPLOYEE', first.id);
    const [manager, scoped, stranger] = await Promise.all([user('Catalog'), user('Department'), user('Unprivileged')]);
    async function grant(userId: string, code: string, scope: DataScope = 'ALL', effect: PermissionEffect = 'ALLOW') {
      const permission = await prisma.permission.upsert({
        where: { code }, update: {}, create: { code, name: code, module: 'catalog', action: code.split('.')[1] },
      });
      await prisma.userPermission.upsert({
        where: { userId_permissionId: { userId, permissionId: permission.id } },
        update: { effect, dataScope: scope }, create: { userId, permissionId: permission.id, effect, dataScope: scope },
      });
    }
    for (const code of Object.values(catalogPermissions)) await grant(manager.id, code);
    const [category, technology] = await Promise.all([
      prisma.serviceCategory.create({ data: { code: '83-C' + nonce, name: 'Test category', createdById: manager.id } }),
      prisma.technologyCategory.create({ data: { code: '83-T' + nonce, name: 'Test technology', createdById: manager.id } }),
    ]);
    const valid = { title: 'Internship ' + nonce, mode: 'HYBRID', categoryId: category.id, departmentId: first.id };
    const root = '/api/catalog/internships';
    const api = (token = manager.token) => request.agent(app.getHttpServer()).set('Authorization', 'Bearer ' + token);
    const create = async (fields: Record<string, unknown> = {}): Promise<{ id: string; code: string; status: string }> =>
      (await api().post(root).send({ ...valid, ...fields }).expect(201)).body.data;
    return { app, prisma, manager, scoped, stranger, grant, valid, other, technology, api, root, create, setScan, setScannerEnabled };
  } catch (error) {
    await app.close();
    throw error;
  }
}

export const freePlan = {
  title: 'Introductory plan', durationValue: 2, durationUnit: 'WEEK', mode: 'HYBRID',
  financialType: 'FREE', currency: 'INR', fee: '0',
};
