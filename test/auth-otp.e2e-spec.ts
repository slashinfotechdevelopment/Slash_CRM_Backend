import { randomUUID } from 'node:crypto';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import { PrismaService } from '../src/database/prisma.service';
import { configureHttpSecurity, httpSecurityOptions } from '../src/common/config/http-security.config';

const { clearMail, mailFor, waitForMail, failNextMail } = require('./e2e/mail.cjs') as {
  clearMail: () => void;
  mailFor: (address: string) => Array<{ text: string }>;
  waitForMail: (address: string) => Promise<Array<{ text: string }>>;
  failNextMail: (address: string) => void;
};

describe('Authentication with isolated OTP delivery', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const addresses = new Map<string, string>();

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication({ logger: false });
    configureHttpSecurity(app, httpSecurityOptions({ NODE_ENV: 'test' }).cors);
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: false },
      }),
    );
    app.useGlobalInterceptors(new TransformInterceptor());
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
    prisma = app.get(PrismaService);
    const run = randomUUID().slice(0, 8);
    for (const fixture of ['login', 'expiry', 'lock', 'inactive', 'retired', 'suspended', 'parallel', 'unverified', 'retry']) {
      const email = fixture + '-' + run + '@example.invalid';
      await prisma.user.create({
        data: {
          userCode: 'OTP-' + fixture + '-' + run,
          name: 'OTP fixture',
          email,
          emailVerifiedAt: fixture === 'unverified' ? null : new Date(),
          status: fixture === 'inactive' || fixture === 'retired' ? 'INACTIVE' : 'ACTIVE',
          deletedAt: fixture === 'suspended' || fixture === 'retired' ? new Date() : null,
          authenticationRetiredAt: fixture === 'retired' ? new Date() : null,
          ...(fixture === 'retired' ? {} : { userType: { connect: { code: 'EMPLOYEE' } } }),
        },
      });
      addresses.set(fixture, email);
    }
  });

  beforeEach(() => clearMail());
  afterAll(async () => app?.close());

  const api = () => request(app.getHttpServer());
  const send = (email: string, purpose = 'LOGIN') =>
    api().post('/api/auth/send-otp').send({ email, purpose });
  const verify = (email: string, otp: string, purpose = 'LOGIN') =>
    api().post('/api/auth/verify-otp').send({ email, otp, purpose });
  const refresh = (refreshToken: string) =>
    api().post('/api/auth/refresh').send({ refreshToken });
  const readOtp = async (email: string) => {
    const messages = await waitForMail(email);
    expect(messages).toHaveLength(1);
    const code = messages[0].text.match(/\b[1-9]\d{5}\b/)?.[0];
    if (!code) throw new Error('The simulated delivery is missing an OTP.');
    return code;
  };

  it('issues a session, consumes the OTP, rotates refresh tokens and revokes on logout', async () => {
    const email = addresses.get('login')!;
    await send(email).expect(200);
    const otp = await readOtp(email);
    const pending = await prisma.otpRequest.findFirstOrThrow({
      where: { email, status: 'PENDING' },
    });
    expect(pending.otpHash).toMatch(/^[a-f0-9]{64}$/);
    expect(pending.otpHash).not.toBe(otp);

    const login = await verify(email, otp).expect(200);
    const { accessToken, refreshToken } = login.body.data;
    expect(accessToken).toEqual(expect.any(String));
    expect(refreshToken).toEqual(expect.any(String));
    await verify(email, otp).expect(401);
    await api()
      .get('/api/auth/me')
      .set('Authorization', 'Bearer ' + accessToken)
      .expect(200);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(
      await prisma.userSession.count({
        where: { userId: user.id, status: 'ACTIVE' },
      }),
    ).toBe(1);

    const rotations = await Promise.all([refresh(refreshToken), refresh(refreshToken)]);
    expect(rotations.map(({ status }) => status).sort()).toEqual([200, 401]);
    const next = rotations.find(({ status }) => status === 200)!.body.data;
    expect(next.refreshToken).not.toBe(refreshToken);
    await refresh(refreshToken).expect(401);
    await api()
      .post('/api/auth/logout')
      .set('Authorization', 'Bearer ' + next.accessToken)
      .expect(200);
    await api()
      .get('/api/auth/me')
      .set('Authorization', 'Bearer ' + next.accessToken)
      .expect(401);
    await refresh(next.refreshToken).expect(401);
  });

  it('rejects malformed, unknown and inactive login attempts without dispatching email', async () => {
    await send('malformed').expect(400);
    for (const email of [
      'missing@example.invalid',
      addresses.get('inactive')!,
    ]) {
      await send(email).expect(200);
      expect(mailFor(email)).toHaveLength(0);
      await verify(email, '000000').expect(401);
    }
    await api().get('/api/auth/me').expect(401);
    await api()
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid')
      .expect(401);
  });

  it('rate limits OTP resend and rejects expired codes', async () => {
    const email = addresses.get('expiry')!;
    await send(email).expect(200);
    const otp = await readOtp(email);
    await send(email).expect(200);
    expect(mailFor(email)).toHaveLength(1);
    await prisma.otpRequest.updateMany({
      where: { email, status: 'PENDING' },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await verify(email, otp).expect(401);
    expect(
      await prisma.otpRequest.count({
        where: { email, status: 'EXPIRED' },
      }),
    ).toBe(1);
  });

  it('locks an OTP after five invalid codes', async () => {
    const email = addresses.get('lock')!;
    await send(email).expect(200);
    const valid = await readOtp(email);
    for (let attempt = 0; attempt < 5; attempt++)
      await verify(email, '000000').expect(401);
    await verify(email, valid).expect(401);
    expect(
      await prisma.otpRequest.count({
        where: { email, status: 'LOCKED', attempts: 5 },
      }),
    ).toBe(1);
  });

  it('dispatches and consumes one challenge across simultaneous requests', async () => {
    const email = addresses.get('parallel')!;
    const deliveries = await Promise.all([send(email), send(email)]);
    expect(deliveries.map(({ status }) => status).sort()).toEqual([200, 200]);
    const otp = await readOtp(email);
    const attempts = await Promise.all([verify(email, otp), verify(email, otp)]);
    expect(attempts.map(({ status }) => status).sort()).toEqual([200, 401]);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(await prisma.otpRequest.count({ where: { email, status: 'VERIFIED' } })).toBe(1);
    expect(await prisma.userSession.count({ where: { userId: user.id, status: 'ACTIVE' } })).toBe(1);
  });

  it('uses identical public status, body and cache policy for all OTP account states', async () => {
    const missing = 'missing-state@example.invalid';
    const eligible = addresses.get('retry')!;
    const targets = [missing, ...['inactive', 'retired', 'suspended', 'unverified', 'retry'].map(key => addresses.get(key)!)];
    const requested = { success: true, message: 'If your account is eligible, a verification code will be sent.' };
    const invalid = { success: false, message: 'Invalid or expired verification code.' };
    const verifyDurations: number[] = [];
    const sendDurations: number[] = [];
    for (const email of targets) {
      for (const purpose of ['LOGIN', 'EMAIL_VERIFICATION']) {
        const start = performance.now();
        const accepted = await send(email, purpose).expect(200);
        sendDurations.push(performance.now() - start);
        expect(accepted.body).toEqual(requested);
        expect(accepted.headers['cache-control']).toBe('no-store, private');
        const verifyStarted = performance.now();
        const denied = await verify(email, '000000', purpose).expect(401);
        verifyDurations.push(performance.now() - verifyStarted);
        expect(denied.body).toEqual(invalid);
        expect(denied.headers['cache-control']).toBe('no-store, private');
      }
    }
    expect(Math.max(...sendDurations) - Math.min(...sendDurations)).toBeLessThan(350);
    expect(Math.min(...verifyDurations)).toBeGreaterThanOrEqual(175);
    expect(Math.max(...verifyDurations) - Math.min(...verifyDurations)).toBeLessThan(250);
    for (const email of targets.slice(0, 4)) expect(mailFor(email)).toHaveLength(0);
    await readOtp(eligible);
    expect((await send(eligible).expect(200)).body).toEqual(requested);
    expect(mailFor(eligible)).toHaveLength(1);
    const unverified = addresses.get('unverified')!;
    const code = await readOtp(unverified);
    await verify(unverified, code, 'LOGIN').expect(401);
    await verify(unverified, code, 'EMAIL_VERIFICATION').expect(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { email: unverified } })).emailVerifiedAt).toBeInstanceOf(Date);
  });

  it('retries a transient SMTP failure without issuing another challenge', async () => {
    const email = 'retry-delivery-' + randomUUID().slice(0, 8) + '@example.invalid';
    await prisma.user.create({ data: { userCode: 'OTP-' + randomUUID().slice(0, 8), email, name: 'OTP retry',
      emailVerifiedAt: new Date(), userType: { connect: { code: 'EMPLOYEE' } } } });
    failNextMail(email);
    await send(email).expect(200);
    const otp = await readOtp(email);
    expect(await prisma.otpRequest.count({ where: { email } })).toBe(1);
    await verify(email, otp).expect(200);
  }, 18000);

  it('keeps endpoint-wide rate limiting independent of account state', async () => {
    for (let count = 0; count <= 100; count++) {
      if ((await send('invalid-address')).status === 429) break;
    }
    const unknown = await send('unknown-limited@example.invalid').expect(429);
    const known = await send(addresses.get('login')!).expect(429);
    expect(known.body).toEqual(unknown.body);
  }, 18000);
});
