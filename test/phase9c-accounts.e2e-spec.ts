import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import { PrismaService } from '../src/database/prisma.service';
import { createFixtureSession } from './e2e/session-fixtures';

const { clearMail, mailFor, waitForMail } = require('./e2e/mail.cjs') as { clearMail(): void; waitForMail(email: string): Promise<Array<{ text: string }>>; mailFor(email: string): Array<{ text: string }> };
const retired = ['CLI001', 'CLI002', 'CLI003', 'CLI004', 'CLI005'];
const hash = (value: string) => createHash('sha256').update(value).digest('hex');

describe('Phase 9C isolated account architecture', () => {
  let app: INestApplication;
  let db: PrismaService;
  let jwt: JwtService;
  let superToken: string;
  let superId: string;
  const http = () => request(app.getHttpServer());
  const auth = (token = superToken) => request.agent(app.getHttpServer()).set('Authorization', 'Bearer ' + token);
  const byCode = (userCode: string) => db.user.findUniqueOrThrow({ where: { userCode }, include: { userType: true } });
  async function login(code: string) {
    const user = await byCode(code);
    clearMail();
    await http().post('/api/auth/send-otp').send({ email: user.email }).expect(200);
    const otp = (await waitForMail(user.email))[0]?.text.match(/\b[1-9]\d{5}\b/)?.[0];
    assert.ok(otp);
    return (await http().post('/api/auth/verify-otp').send({ email: user.email, otp }).expect(200)).body.data;
  }

  beforeAll(async () => {
    assert.match(process.env.DB_NAME ?? '', /^slash_legacy_test_phase9c_upgrade_[a-f0-9]{10}$/);
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.listen(0, '127.0.0.1');
    db = app.get(PrismaService);
    jwt = app.get(JwtService);
    const superAdmin = await db.user.findFirstOrThrow({ where: { userType: { code: 'SUPER_ADMIN' } } });
    superId = superAdmin.id;
    superToken = (await createFixtureSession(db, jwt, { sub: superId, email: superAdmin.email, userType: 'SUPER_ADMIN' })).token;
  });
  afterAll(async () => { await app?.close(); });

  it('denies OTP, verification, old access tokens, refresh and ordinary reactivation for every retired identity', async () => {
    for (const code of retired) {
      const user = await byCode(code);
      const existingOtp = await db.otpRequest.count({ where: { userId: user.id } });
      clearMail();
      for (const purpose of ['LOGIN', 'EMAIL_VERIFICATION']) {
        await http().post('/api/auth/send-otp').send({ email: user.email, purpose }).expect(200);
        await http().post('/api/auth/verify-otp').send({ email: user.email, purpose, otp: '123456' }).expect(401);
      }
      expect(mailFor(user.email)).toHaveLength(0);
      expect(await db.otpRequest.count({ where: { userId: user.id } })).toBe(existingOtp);
      const fixture = await createFixtureSession(db, jwt, { sub: user.id, email: user.email, userType: 'CLIENT', roles: ['SALES'] });
      const refreshToken = randomUUID();
      await db.userSession.update({ where: { id: fixture.session.id }, data: { refreshTokenHash: hash(refreshToken) } });
      await auth(fixture.token).get('/api/auth/me').expect(401);
      await http().post('/api/auth/refresh').send({ refreshToken }).expect(401);
      for (const identifier of [user.id, code, user.email]) {
        await auth().post('/api/users/restore').send({ identifier }).expect(403);
      }
      const activated = await auth().patch('/api/users/' + user.id + '/status').send({ status: 'ACTIVE' });
      expect([403, 404]).toContain(activated.status);
      expect((await byCode(code))).toMatchObject({ status: 'INACTIVE', userTypeId: null, authenticationRetiredAt: expect.any(Date) });
    }
    const found = (await auth().get('/api/users?search=CLI001&onlyDeleted=true').expect(200)).body.data;
    expect(JSON.stringify(found)).not.toContain('CLI001');
    const report = (await auth().get('/api/admin/employees/activity?limit=100').expect(200)).body.data;
    for (const code of retired) expect(JSON.stringify(report)).not.toContain(code);
  });

  it('rejects a retired identity even when an isolated negative fixture attaches a real staff role', async () => {
    const user = await byCode('CLI005');
    const role = await db.role.findUniqueOrThrow({ where: { code: 'SALES' } });
    await db.userRole.create({ data: { userId: user.id, roleId: role.id } });
    try {
      const fixture = await createFixtureSession(db, jwt, { sub: user.id, email: user.email, userType: 'EMPLOYEE', roles: ['SALES'] });
      await auth(fixture.token).get('/api/leads').expect(401);
    } finally {
      await db.userRole.delete({ where: { userId_roleId: { userId: user.id, roleId: role.id } } });
    }
  });

  it('preserves former Admin permissions and Task peer visibility without granting Catalog, document Settings or the protected dashboard', async () => {
    const second = await byCode('A002');
    const dept = await db.department.findUniqueOrThrow({ where: { code: 'MANAGEMENT' } });
    const task = await db.task.create({ data: { taskCode: 'P9C' + randomUUID().slice(0, 8), title: 'Isolated peer visibility fixture',
      description: 'Synthetic task for the peer visibility check', startDate: new Date('2026-11-28T00:00:00Z'),
      departmentId: dept.id, createdById: superId, assigneeId: second.id } });
    for (const code of ['A001', 'A002']) {
      const loginResponse = await login(code);
      const account = auth(loginResponse.accessToken);
      const profile = (await account.get('/api/auth/me').expect(200)).body.data;
      expect(profile.userType.code).toBe('EMPLOYEE');
      expect(profile.roles.map((r: { code: string }) => r.code)).toEqual(['ADMIN']);
      expect(profile.permissions).toHaveLength(136);
      expect(profile.departments).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'MANAGEMENT', isPrimary: true })]));
      for (const route of ['/api/users', '/api/tasks', '/api/tasks/' + task.id, '/api/attendance/today',
        '/api/leave/types', '/api/leads', '/api/clients', '/api/deals', '/api/settings/experience'])
        await account.get(route).expect(200);
      for (const route of ['/api/catalog/courses', '/api/settings/documents/numbering', '/api/admin/employees/activity'])
        await account.get(route).expect(403);
      const refresh = await http().post('/api/auth/refresh').send({ refreshToken: loginResponse.refreshToken }).expect(200);
      await auth(refresh.body.data.accessToken).get('/api/auth/me').expect(200);
    }
  });

  it('creates only internal employees with named grants, preserves protected accounts and honors DENY and target scope', async () => {
    const dept = await db.department.findUniqueOrThrow({ where: { code: 'MANAGEMENT' } });
    const unique = randomUUID().slice(0, 8);
    const input = { name: 'Phase 9C isolated employee', email: 'phase9c-' + unique + '@example.invalid',
      roles: ['HR'], departments: [dept.id], profile: {} };
    await auth().post('/api/users').send({ ...input, userType: 'CLIENT' }).expect(400);
    await auth().post('/api/users').send({ ...input, userType: 'ADMIN' }).expect(400);
    clearMail();
    const created = (await auth().post('/api/users').send(input).expect(201)).body.data;
    const user = await db.user.findUniqueOrThrow({ where: { email: input.email },
      include: { userType: true, employeeProfile: true, userRoles: { include: { role: true } }, departments: true } });
    expect(user).toMatchObject({ id: created.id, userType: { code: 'EMPLOYEE' }, employeeProfile: { designation: null },
      userRoles: [{ role: { code: 'HR' } }], departments: [{ departmentId: dept.id, isPrimary: true }] });
    const otp = mailFor(input.email)[0]?.text.match(/\b[1-9]\d{5}\b/)?.[0];
    assert.ok(otp);
    const onboarding = (await http().post('/api/auth/verify-otp').send({ email: input.email, otp, purpose: 'EMAIL_VERIFICATION' }).expect(200)).body.data;
    await auth(onboarding.accessToken).get('/api/auth/me').expect(200);
    const operator = await byCode('A001');
    const legacy = (await login(operator.userCode)).accessToken;
    await auth(legacy).patch('/api/users/' + superId + '/status').send({ status: 'INACTIVE' }).expect(403);
    const view = await db.permission.findUniqueOrThrow({ where: { code: 'users.view' } });
    const update = await db.permission.findUniqueOrThrow({ where: { code: 'users.update' } });
    const direct = await db.userPermission.create({ data: { userId: operator.id, permissionId: view.id, effect: 'DENY' } });
    const own = await db.userPermission.create({ data: { userId: operator.id, permissionId: update.id, effect: 'ALLOW', dataScope: 'OWN' } });
    try {
      await auth(legacy).get('/api/users').expect(403);
      await db.userPermission.update({ where: { userId_permissionId: { userId: own.userId, permissionId: own.permissionId } },
        data: { dataScope: 'DEPARTMENT' } });
      await auth(legacy).patch('/api/users/' + user.id).send({ name: 'Denied view fixture' }).expect(403);
      expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).name).toBe(input.name);
      await db.userPermission.delete({ where: { userId_permissionId: { userId: direct.userId, permissionId: direct.permissionId } } });
      await db.userPermission.update({ where: { userId_permissionId: { userId: own.userId, permissionId: own.permissionId } },
        data: { dataScope: 'OWN' } });
      await auth(legacy).patch('/api/users/' + user.id).send({ name: 'Scope probe' }).expect(403);
      await db.userPermission.update({ where: { userId_permissionId: { userId: own.userId, permissionId: own.permissionId } },
        data: { dataScope: 'DEPARTMENT' } });
      await auth(legacy).patch('/api/users/' + user.id).send({ name: 'Allowed department fixture' }).expect(200);
      const outside = await db.user.findFirstOrThrow({ where: { deletedAt: null, userType: { code: 'EMPLOYEE' },
        departments: { some: { departmentId: { not: dept.id } }, none: { departmentId: dept.id } } }, select: { id: true } });
      await auth(legacy).patch('/api/users/' + outside.id).send({ name: 'Outside department fixture' }).expect(403);
    } finally {
      for (const permission of [direct, own])
        await db.userPermission.deleteMany({ where: { userId: permission.userId, permissionId: permission.permissionId } });
    }
  });

  it('retains CLI006 HR access and leave balances and keeps business clients independent', async () => {
    const member = await byCode('CLI006');
    const credentials = await login('CLI006');
    const profile = (await auth(credentials.accessToken).get('/api/auth/me').expect(200)).body.data;
    expect(profile).toMatchObject({ userCode: 'CLI006', userType: { code: 'EMPLOYEE' }, roles: [{ code: 'HR' }] });
    expect(profile).not.toHaveProperty('clientProfile');
    expect(await db.leaveBalance.count({ where: { userId: member.id } })).toBe(5);
    await auth(credentials.accessToken).get('/api/leave/balances/my').expect(200);
    const client = await db.client.findFirstOrThrow({ where: { deletedAt: null } });
    await auth().get('/api/clients/' + client.id).expect(200);
    await auth().get('/api/clients/' + client.id + '/employees').expect(200);
    await auth().get('/api/clients/' + client.id + '/accounts').expect(404);
    await auth().get('/api/clients/' + client.id + '/login').expect(404);
    await auth().put('/api/clients/' + client.id + '/login').send({ userId: member.id }).expect(404);
    await auth().delete('/api/clients/' + client.id + '/login').expect(404);
  });
});
