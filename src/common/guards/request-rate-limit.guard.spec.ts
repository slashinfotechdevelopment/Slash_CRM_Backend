import { Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Throttle, ThrottlerModule } from '@nestjs/throttler';
import type { Express } from 'express';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { sendOtpThrottle } from '../../modules/auth/routes/auth.routes';
import { TaskAttachmentController } from '../../modules/tasks/controllers/task-attachment.controller';
import { TaskAttachmentService } from '../../modules/tasks/services/task-attachment.service';
import { SettingsBrandController } from '../../modules/settings/controllers/settings-brand.controller';
import { SettingsBrandingService } from '../../modules/settings/services/settings-branding.service';
import { PermissionsGuard } from './permissions.guard';
import { Public } from '../../modules/auth/decorators/public.decorator';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';
import { dashboardSectionThrottle } from '../../modules/insights/routes/insights.routes';
import { HttpExceptionFilter } from '../filters/http-exception.filter';
import { trustedProxyAddresses } from '../config/trusted-proxy.config';
import { BoundedThrottleStorage } from './bounded-throttle.storage';
import { rateLimits, RequestRateLimitGuard } from './request-rate-limit.guard';

@Controller()
class RateFixture {
  @Get('employees')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 2, ttl: 60_000 } })
  employees() { return 'employee'; }

  @Get('dashboard/:section')
  @UseGuards(JwtAuthGuard)
  @Throttle(dashboardSectionThrottle)
  dashboard(@Param('section') section: string) { return section; }

  @Post('auth/send-otp')
  @Public()
  @Throttle(sendOtpThrottle)
  otp() { return { success: true }; }

  @Get('public')
  @Throttle({ default: { limit: 2, ttl: 60_000 } })
  public() { return 'public'; }
}

const secret = 'isolated-jest-fixture-key';
const actors = new Map([['a1', 'employee-a'], ['a2', 'employee-a'], ['b1', 'employee-b'],
  ['disabled', 'employee-disabled']]);

describe('request rate limiting', () => {
  let app: INestApplication;
  let storage: BoundedThrottleStorage;
  let jwt: JwtService;
  const session = jest.fn(({ where }: { where: { id: string; userId: string } }) =>
    actors.get(where.id) === where.userId ? { id: where.id } : null);
  const user = jest.fn(({ where }: { where: { id: string } }) =>
    where.id === 'employee-disabled' ? null : { userType: { code: 'EMPLOYEE' } });
  const signed = (sub: string, sessionId: string) => jwt.sign({ sub, sessionId }, { secret, expiresIn: '10m' });
  const http = () => request(app.getHttpServer());
  const scan = jest.fn(() => ({ accepted: true }));
  const employee = (token: string) => http().get('/employees').set('Authorization', 'Bearer ' + token);

  beforeEach(async () => {
    storage = new BoundedThrottleStorage();
    const testing = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot({ throttlers: [{ name: 'default', ttl: 60_000, limit: 100 }], storage })],
      controllers: [RateFixture, TaskAttachmentController, SettingsBrandController],
      providers: [JwtAuthGuard, JwtService, { provide: ConfigService, useValue: { getOrThrow: () => secret } },
        { provide: PrismaService, useValue: { userSession: { findFirst: session }, user: { findFirst: user } } },
        { provide: APP_GUARD, useClass: RequestRateLimitGuard },
        { provide: TaskAttachmentService, useValue: { rescanAttachment: scan } },
        { provide: SettingsBrandingService, useValue: { rescan: scan } }],
    }).overrideGuard(PermissionsGuard).useValue({ canActivate: () => true }).compile();
    jwt = testing.get(JwtService);
    app = testing.createNestApplication({ logger: false });
    const express: Express = app.getHttpAdapter().getInstance();
    express.set('trust proxy', false);
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
    jest.clearAllMocks();
  });

  afterEach(async () => { await app?.close(); });

  it('shares one employee quota across verified sessions while preserving another employee quota', async () => {
    await employee(signed('employee-a', 'a1')).expect(200);
    await employee(signed('employee-a', 'a2')).expect(200);
    const denied = await employee(signed('employee-a', 'a1')).expect(429);
    expect(denied.body).toMatchObject({ success: false, message: expect.any(String) });
    expect(Number(denied.headers['retry-after'])).toBeGreaterThan(0);
    await employee(signed('employee-b', 'b1')).set('X-User-Id', 'employee-a').query({ userId: 'employee-a' }).expect(200);
    expect(session).toHaveBeenCalledTimes(4);
    expect(user).toHaveBeenCalledTimes(4);
  });

  it.each(['/tasks/task-fixture/attachments/file-fixture/rescan', '/settings/branding/logo/file-fixture/rescan'])(
    'limits the ninth authenticated scan for %s and keeps the same-IP employee quota separate', async path => {
      const rescan = (sub: string, sessionId: string) =>
        http().post(path).set('Authorization', 'Bearer ' + signed(sub, sessionId));
      for (let n = 0; n < 8; n++) {
        const sessionId = n % 2 === 0 ? 'a1' : 'a2';
        await rescan('employee-a', sessionId).expect(200);
      }
      const denied = await rescan('employee-a', 'a1').expect(429);
      expect(Number(denied.headers['retry-after'])).toBeGreaterThan(0);
      await rescan('employee-b', 'b1').expect(200);
      expect(scan).toHaveBeenCalledTimes(9);
    },
  );

  it('uses the anonymous bucket for expired tokens, revoked sessions and disabled accounts', async () => {
    const expired = jwt.sign({ sub: 'employee-a', sessionId: 'a1' }, { secret, expiresIn: -60 });
    await employee(expired).expect(401);
    await employee(signed('employee-a', 'revoked')).expect(401);
    await employee(signed('employee-disabled', 'disabled')).expect(429);
    await employee(signed('employee-a', 'a1')).expect(200);
    expect(user).toHaveBeenCalledTimes(2);
  });

  it('retains public and OTP limits when credentials are included', async () => {
    const token = signed('employee-b', 'b1');
    for (let i = 0; i < sendOtpThrottle.default.limit; i++) {
      await http().post('/auth/send-otp').set('Authorization', 'Bearer ' + token).send({ email: 'fixture@example.invalid' }).expect(201);
    }
    await http().post('/auth/send-otp').set('Authorization', 'Bearer ' + token).expect(429);
    await http().get('/public').expect(200);
    await http().get('/public').expect(200);
    await http().get('/public').expect(429);
    expect(session).not.toHaveBeenCalled();
  });

  it('ignores forwarded client addresses from untrusted peers', async () => {
    const settings: Express = app.getHttpAdapter().getInstance();
    settings.set('trust proxy', trustedProxyAddresses('192.0.2.10/32,2001:db8:ace::/64'));
    await http().get('/public').set('X-Forwarded-For', '192.0.2.1').expect(200);
    await http().get('/public').set('X-Forwarded-For', '192.0.2.2').expect(200);
    await http().get('/public').set('X-Forwarded-For', '192.0.2.3').expect(429);
  });

  it('counts dashboard requests by the nine supported sections and groups unknown names', async () => {
    const path = (section: string) => http().get('/dashboard/' + section).set('Authorization', 'Bearer ' + signed('employee-a', 'a1'));
    for (let i = 0; i < 40; i++) await path('sales').expect(200);
    await path('sales').expect(429);
    await path('management').expect(200);
    for (let i = 0; i < 40; i++) await path('unknown-' + i).expect(200);
    await path('other-unknown').expect(429);
  });

  it('enforces the process-wide cap before authentication', async () => {
    for (let i = 0; i < rateLimits.process; i++)
      await storage.increment('aggregate:process', 60_000, rateLimits.process, 60_000);
    await employee(signed('employee-a', 'a1')).expect(429);
    expect(session).not.toHaveBeenCalled();
  });
});

describe('bounded throttle storage', () => {
  it('keeps known counters active and rejects new keys at capacity until expiry', async () => {
    let time = 10;
    const storage = new BoundedThrottleStorage(2, () => time);
    for (const key of ['a', 'b']) expect((await storage.increment(key, 60_000, 2, 60_000)).isBlocked).toBe(false);
    expect((await storage.increment('c', 60_000, 2, 60_000)).isBlocked).toBe(true);
    expect((await storage.increment('a', 60_000, 2, 60_000)).totalHits).toBe(2);
    time += 61_000;
    expect((await storage.increment('c', 60_000, 2, 60_000)).isBlocked).toBe(false);
  });
});
