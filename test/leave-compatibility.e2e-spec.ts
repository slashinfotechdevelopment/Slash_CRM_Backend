import { randomUUID } from 'node:crypto';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { createFixtureSession } from './e2e/session-fixtures';

describe('Leave policy allocation on the migrated schema', () => {
  let app: INestApplication | undefined;
  afterAll(async () => app?.close());

  it('persists all four allocation fields and exposes them through protected live reads', async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    const prisma = app.get(PrismaService);
    const actor = await prisma.user.findFirstOrThrow({
      where: { status: 'ACTIVE', deletedAt: null, userType: { code: 'SUPER_ADMIN' } },
    });
    const session = await createFixtureSession(prisma, app.get(JwtService), {
      sub: actor.id, email: actor.email, userCode: actor.userCode, userType: 'SUPER_ADMIN',
    });
    const api = request(app.getHttpServer());
    const authorization = 'Bearer ' + session.token;
    const code = 'LEAVE_' + randomUUID().toUpperCase();
    const allocation = {
      accrualFrequency: 'MONTHLY', annualAllocation: 12.5, monthlyAllocation: 2.5,
      maxDaysPerMonth: 4.5, carryForwardExpiryMonths: 3,
    };
    const expected = {
      ...allocation, annualAllocation: '12.5', monthlyAllocation: '2.5', maxDaysPerMonth: '4.5',
    };
    try {
      const type = await api.post('/api/leave/types').set('Authorization', authorization)
        .send({ name: 'Allocation compatibility', code, ...allocation }).expect(201);
      const id = type.body.data.leaveType.id;
      expect(type.body.data.policyVersion).toMatchObject(expected);
      await api.get('/api/leave/types/' + id).expect(401);
      const detail = await api.get('/api/leave/types/' + id).set('Authorization', authorization).expect(200);
      expect(detail.body.data).toMatchObject({ code, policies: [expected] });
      const list = await api.get('/api/leave/types').set('Authorization', authorization).expect(200);
      expect(list.body.data).toEqual(expect.arrayContaining([expect.objectContaining({
        id, currentPolicy: expect.objectContaining(expected),
      })]));
      const policy = await prisma.leavePolicyVersion.findFirstOrThrow({ where: { leaveTypeId: id } });
      expect(JSON.parse(JSON.stringify(policy))).toMatchObject(expected);
    } finally {
      const type = await prisma.leaveType.findUnique({ where: { code }, select: { id: true } });
      if (type) {
        await prisma.leavePolicyVersion.deleteMany({ where: { leaveTypeId: type.id } });
        await prisma.leaveType.delete({ where: { id: type.id } });
      }
      await prisma.userSession.delete({ where: { id: session.session.id } });
    }
  }, 30000);
});
