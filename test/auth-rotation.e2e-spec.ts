import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { createConnection } from 'mariadb';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import { PrismaService } from '../src/database/prisma.service';
import { SettingsSecretsService } from '../src/modules/settings/services/settings-secrets.service';

const { testTarget, verifyMigrated } = require('./e2e/database.cjs');
const { clearMail, waitForMail } = require('./e2e/mail.cjs') as {
  clearMail(): void; waitForMail(email: string): Promise<Array<{ text: string }>>;
};
const { invalidateAuthenticationState } = require('../ops/invalidate-slash-authentication-state.cjs');

async function start() {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = module.createNestApplication({ logger: false });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
  app.useGlobalInterceptors(new TransformInterceptor());
  await app.init();
  return app;
}

it('rehearses isolated JWT and OTP key rotation while preserving identity, grants and Settings encryption', async () => {
  const original = { jwt: process.env.JWT_SECRET, otp: process.env.OTP_HMAC_SECRET,
    settingsVersion: process.env.SLASH_SETTINGS_KEY_VERSION, settingsKeys: process.env.SLASH_SETTINGS_KEYS };
  const target = testTarget(process.env.SLASH_E2E_DATABASE_URL, 'legacy');
  const verified = await verifyMigrated(target, resolve(__dirname, '..'));
  expect(verified.database).toBe(target.database);
  expect(verified.migrations).toBe(39);
  const email = 'rotation-' + randomUUID().slice(0, 10) + '@example.invalid';
  let app: INestApplication | undefined;
  let settingsEnvelope: string;
  const settingsValue = randomBytes(32).toString('hex');
  const api = () => request(app!.getHttpServer());
  const code = async () => {
    const messages = await waitForMail(email);
    const otp = messages.at(-1)?.text.match(/\b[1-9]\d{5}\b/)?.[0];
    if (!otp) throw new Error('The isolated rotation fixture did not receive an OTP.');
    return otp;
  };
  try {
    process.env.SLASH_SETTINGS_KEY_VERSION = 'qa-settings-v1';
    process.env.SLASH_SETTINGS_KEYS = JSON.stringify({ 'qa-settings-v1': randomBytes(32).toString('base64') });
    app = await start();
    const db = app.get(PrismaService);
    const user = await db.user.create({ data: { userCode: 'ROT-' + randomUUID().slice(0, 8), email,
      name: 'Rotation fixture', emailVerifiedAt: new Date(), userType: { connect: { code: 'EMPLOYEE' } } } });
    const before = await Promise.all([
      db.user.findUniqueOrThrow({ where: { id: user.id } }), db.rolePermission.count(),
      db.userPermission.count(), db.organizationDocumentNumber.count(), db.paymentPolicy.findUnique({ where: { id: 1 } }),
    ]);
    settingsEnvelope = app.get(SettingsSecretsService).seal(settingsValue, 'rotation-fixture');
    await api().post('/api/auth/send-otp').send({ email }).expect(200);
    const access = (await api().post('/api/auth/verify-otp').send({ email, otp: await code() }).expect(200)).body.data;
    await expect(app.get(JwtService).verifyAsync(access.accessToken)).resolves.toMatchObject({ sub: user.id });
    await api().get('/api/auth/me').set('Authorization', 'Bearer ' + access.accessToken).expect(200);
    clearMail();
    await api().post('/api/auth/send-otp').send({ email }).expect(200);
    const oldOtp = await code();
    await app.close();
    app = undefined;

    const connection = await createConnection(target);
    try {
      const [actual] = await connection.query('SELECT DATABASE() AS name, @@port AS port');
      expect(actual.name).toBe(target.database);
      expect(Number(actual.port)).toBe(target.port);
      expect(await invalidateAuthenticationState(connection)).toEqual({ revokedSessions: 1, cancelledChallenges: 1 });
    } finally { await connection.end(); }
    process.env.JWT_SECRET = randomBytes(32).toString('hex');
    process.env.OTP_HMAC_SECRET = randomBytes(32).toString('hex');
    app = await start();
    await expect(app.get(JwtService).verifyAsync(access.accessToken)).rejects.toThrow('invalid signature');
    await api().get('/api/auth/me').set('Authorization', 'Bearer ' + access.accessToken).expect(401);
    await api().post('/api/auth/refresh').send({ refreshToken: access.refreshToken }).expect(401);
    await api().post('/api/auth/verify-otp').send({ email, otp: oldOtp }).expect(401);
    const rotated = app.get(PrismaService);
    expect(await rotated.userSession.count({ where: { userId: user.id, status: 'REVOKED' } })).toBe(1);
    expect(await rotated.otpRequest.count({ where: { userId: user.id, status: 'CANCELLED' } })).toBe(1);
    expect(app.get(SettingsSecretsService).open(settingsEnvelope, 'rotation-fixture')).toBe(settingsValue);
    expect(await Promise.all([
      rotated.user.findUniqueOrThrow({ where: { id: user.id } }), rotated.rolePermission.count(),
      rotated.userPermission.count(), rotated.organizationDocumentNumber.count(),
      rotated.paymentPolicy.findUnique({ where: { id: 1 } }),
    ])).toEqual(before);
    clearMail();
    await api().post('/api/auth/send-otp').send({ email }).expect(200);
    const next = (await api().post('/api/auth/verify-otp').send({ email, otp: await code() }).expect(200)).body.data;
    await api().post('/api/auth/refresh').send({ refreshToken: next.refreshToken }).expect(200);
  } finally {
    await app?.close();
    for (const [name, value] of Object.entries({ JWT_SECRET: original.jwt, OTP_HMAC_SECRET: original.otp,
      SLASH_SETTINGS_KEY_VERSION: original.settingsVersion, SLASH_SETTINGS_KEYS: original.settingsKeys })) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}, 30000);
