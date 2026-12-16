import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import { PrismaService } from '../src/database/prisma.service';
import { SettingsSecretsService } from '../src/modules/settings/services/settings-secrets.service';
import { settingsPermissions } from '../src/modules/settings/constants/settings-permissions.constants';
import { SettingsStoreService } from '../src/modules/settings/services/settings-store.service';
import { ClamAvScannerService } from '../src/modules/tasks/storage/services/clamav-scanner.service';
import { createFixtureSession, createTaskTestUser } from './e2e/session-fixtures';

const root = '/api/settings';
const logo = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP2kAAAAASUVORK5CYII=', 'base64');

describe('Phase 9.1 Settings against isolated MySQL', () => {
  let app: INestApplication;
  let db: PrismaService;
  let token: string;
  let actorId: string;
  let enabled = false;
  let status = 'CLEAN';
  const send = () => request(app.getHttpServer());
  const auth = () => request.agent(app.getHttpServer()).set('Authorization', 'Bearer ' + token);
  const suffix = randomUUID().slice(0, 8);

  beforeAll(async () => {
    assert.match(process.env.DB_NAME ?? '', /^slash_legacy_test_phase91_fresh_[a-f0-9]{10}$/);
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ClamAvScannerService).useValue({
        isEnabled: () => enabled,
        scanFile: async (name: string) => ({ status, scannedSha256: createHash('sha256').update(await readFile(name)).digest('hex') }),
      }).compile();
    app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    app.useGlobalInterceptors(new TransformInterceptor());
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.listen(0, '127.0.0.1');
    db = app.get(PrismaService);
    const actor = await db.user.findFirstOrThrow({ where: { userType: { code: 'SUPER_ADMIN' }, status: 'ACTIVE' } });
    actorId = actor.id;
    token = (await createFixtureSession(db, app.get(JwtService), {
      sub: actor.id, email: actor.email, userCode: actor.userCode, userType: 'SUPER_ADMIN',
    })).token;
  });

  afterAll(async () => {
    delete process.env.SLASH_SETTINGS_KEYS;
    delete process.env.SLASH_SETTINGS_KEY_VERSION;
    await app?.close();
  });

  it('initializes once, rejects a stale update, and separates profile and shell fields', async () => {
    const current = (await auth().get(root + '/profile').expect(200)).body.data;
    expect(current).toMatchObject({ version: 0, configured: false, panConfigured: false });
    const initialDisplay = (await auth().get(root + '/general').expect(200)).body.data;
    expect(initialDisplay).toMatchObject({ timezone: 'Asia/Kolkata', locale: 'en-IN', dateFormat: 'DD/MM/YYYY', timeFormat: '12_HOUR' });
    const result = await Promise.all([
      auth().patch(root + '/profile').send({ version: 0, displayName: 'Settings fixture A' }),
      auth().patch(root + '/profile').send({ version: 0, displayName: 'Settings fixture B' }),
    ]);
    expect(result.map(row => row.status).sort()).toEqual([200, 412]);
    expect(await db.organizationProfile.count()).toBe(1);
    await auth().patch(root + '/profile').send({ version: 1, pan: 'ABCDE1234F' }).expect(503);
    process.env.SLASH_SETTINGS_KEY_VERSION = 'isolation';
    process.env.SLASH_SETTINGS_KEYS = JSON.stringify({ isolation: randomBytes(32).toString('base64') });
    const changed = await auth().patch(root + '/profile').send({
      version: 1, displayName: 'Settings fixture', legalName: 'Settings fixture legal', supplierState: '29',
      gstin: '29ABCDE1234F1Z5', pan: 'ABCDE1234F',
      addresses: [{ kind: 'REGISTERED', line1: 'Synthetic address', city: 'Bengaluru', region: 'Karnataka', country: 'IN' }],
      contacts: [{ purpose: 'AUTHORIZED', channel: 'EMAIL', value: 'fixture@example.invalid', isPrimary: true }],
    }).expect(200);
    expect(changed.body.data).toMatchObject({ version: 2, configured: true, panConfigured: true });
    expect(JSON.stringify(changed.body.data)).not.toContain('panSecret');
    const shell = (await auth().get(root + '/experience').expect(200)).body.data;
    expect(Object.keys(shell).sort()).toEqual(['dateFormat', 'displayName', 'locale', 'logoAvailable', 'timeFormat', 'timezone']);
    await auth().patch(root + '/general').send({ version: initialDisplay.version, timezone: 'Invalid/Zone' }).expect(400);
    await send().get(root + '/experience').expect(401);
  });

  it('enforces installation scope and explicit DENY, including against a role allowance', async () => {
    const jwt = app.get(JwtService);
    const user = await createTaskTestUser(db, jwt, 'settings-agent', 'EMPLOYEE', undefined);
    const client = await createTaskTestUser(db, jwt, 'settings-client', 'CLIENT', undefined);
    const code = settingsPermissions.profileView;
    const permission = await db.permission.upsert({
      where: { code }, update: {},
      create: { code, module: 'settings', action: 'profile.view', name: 'View organization profile' },
    });
    const role = await db.role.create({ data: { code: 'SETTINGS_TEST_' + suffix, name: 'Settings Test ' + suffix,
      permissions: { create: { permissionId: permission.id, dataScope: 'ALL' } },
      users: { create: { userId: user.id } },
    } });
    expect(role).toBeDefined();
    const get = (key: string) => send().get(root + '/profile').set('Authorization', 'Bearer ' + key);
    await get(user.token).expect(200);
    const direct = await db.userPermission.create({ data: { userId: user.id, permissionId: permission.id, effect: 'ALLOW', dataScope: 'OWN' } });
    await get(user.token).expect(403);
    await db.userPermission.update({ where: { userId_permissionId: { userId: direct.userId, permissionId: direct.permissionId } },
      data: { effect: 'DENY' } });
    await get(user.token).expect(403);
    await db.userPermission.create({ data: { userId: client.id, permissionId: permission.id, effect: 'ALLOW', dataScope: 'ALL' } });
    await get(client.token).expect(401);
    await send().get(root + '/experience').set('Authorization', 'Bearer ' + client.token).expect(401);
  });

  it('publishes only one concurrent overlapping version and reconciles exact component totals', async () => {
    const tax = (await auth().post(root + '/tax-codes').send({ code: 'GST_' + suffix, name: 'Synthetic GST', classification: 'TAXABLE' }).expect(201)).body.data;
    const make = async () => (await auth().post(root + '/tax-codes/' + tax.id + '/versions').send({
      effectiveFrom: '2026-01-01', cgst: '3.1250', sgst: '3.1250', igst: '6.2500', reference: 'Synthetic verification',
    }).expect(201)).body.data;
    const first = await make(), second = await make();
    const publish = (row: { id: string; version: number }) => auth().post(root + '/tax-versions/' + row.id + '/activate').send({ version: row.version });
    const results = await Promise.all([publish(first), publish(second)]);
    expect(results.map(row => row.status).sort()).toEqual([200, 409]);
    const preview = { taxCodeId: tax.id, taxDate: '2026-11-01', mode: 'INCLUSIVE', fee: '106.25', supplyKind: 'DOMESTIC' };
    const local = await auth().post(root + '/tax-preview').send({ ...preview, placeState: '29' }).expect(200);
    expect(local.body.data).toMatchObject({ taxableAmount: '100.00', taxAmount: '6.25', finalPayableAmount: '106.25',
      components: [{ kind: 'CGST', rate: '3.1250', amount: '3.13' }, { kind: 'SGST', rate: '3.1250', amount: '3.12' }] });
    const remote = await auth().post(root + '/tax-preview').send({ ...preview, placeState: '27', fee: '100', mode: 'EXCLUSIVE' }).expect(200);
    expect(remote.body.data.components).toEqual([{ kind: 'IGST', rate: '6.2500', amount: '6.25' }]);
    await auth().post(root + '/tax-preview').send({ ...preview, billingAddress: 'Ignored source' }).expect(400);
    const winner = results.find(row => row.status === 200)!.body.data;
    await auth().patch(root + '/tax-versions/' + winner.id).send({ version: winner.version, cgst: '4' }).expect(409);
    const zero = (await auth().post(root + '/tax-codes').send({ code: 'ZERO_' + suffix, name: 'Synthetic zero rated', classification: 'ZERO_RATED' }).expect(201)).body.data;
    const zeroRate = (await auth().post(root + '/tax-codes/' + zero.id + '/versions').send({
      effectiveFrom: '2026-01-01', cgst: '0', sgst: '0', igst: '0', reference: 'Synthetic zero rated',
    }).expect(201)).body.data;
    await publish(zeroRate).expect(200);
    await auth().post(root + '/tax-preview').send({ ...preview, taxCodeId: zero.id, supplyKind: 'EXPORT' }).expect(400);
    const exported = (await auth().post(root + '/tax-preview').send({
      ...preview, taxCodeId: zero.id, supplyKind: 'EXPORT', eligibilityReference: 'Synthetic review',
    }).expect(200)).body.data;
    expect(exported).toMatchObject({ taxAmount: '0.00', classification: 'ZERO_RATED', components: [] });
  });

  it('encrypts bank secrets and keeps default replacement consistent', async () => {
    const secret = '0000111122223333';
    const upi = 'fixture@example';
    const make = (accountNumber: string) => auth().post(root + '/bank-accounts').send({
      holder: 'Fixture company', bank: 'Fixture bank', branch: 'Fixture branch', ifsc: 'TEST0000001', accountNumber, upi,
    });
    const first = (await make(secret).expect(201)).body.data;
    const second = (await make('0000333344445555').expect(201)).body.data;
    expect(first.accountMask).toBe('••••3333');
    expect(JSON.stringify(first)).not.toContain(secret);
    expect(JSON.stringify(first)).not.toContain(upi);
    const prior = await db.organizationBankAccount.findUniqueOrThrow({ where: { id: first.id } });
    expect(prior.accountSecret).not.toContain(secret);
    const keyring = app.get(SettingsSecretsService);
    expect(keyring.open(prior.accountSecret, 'bank:' + first.id + ':account')).toBe(secret);
    expect(() => keyring.open(prior.accountSecret, 'bank:' + second.id + ':account')).toThrow();
    const updated = (await auth().patch(root + '/bank-accounts/' + first.id).send({ version: first.version, accountNumber: secret }).expect(200)).body.data;
    expect((await db.organizationBankAccount.findUniqueOrThrow({ where: { id: first.id } })).accountSecret).not.toBe(prior.accountSecret);
    const finance = (await auth().get(root + '/finance').expect(200)).body.data;
    expect(finance).toMatchObject({ currency: 'INR', fiscalMonth: 4, fiscalDay: 1, moneyScale: 2, rounding: 'HALF_UP', defaultTermsId: null });
    const terms = (await auth().post(root + '/payment-terms').send({ code: 'NET30_' + suffix, name: 'Net 30', dueDays: 30 }).expect(201)).body.data;
    await auth().post(root + '/payment-methods').send({ code: 'BACS_' + suffix, name: 'Bank transfer', kind: 'BANK_TRANSFER' }).expect(201);
    const current = (await auth().patch(root + '/finance').send({ version: finance.version, defaultBankId: first.id,
      defaultTermsId: terms.id, advanceMode: 'PERCENT', advanceValue: '12.50' }).expect(200)).body.data;
    await auth().patch(root + '/bank-accounts/' + first.id).send({ version: updated.version, status: 'INACTIVE' }).expect(409);
    await auth().patch(root + '/payment-terms/' + terms.id).send({ version: terms.version, status: 'INACTIVE' }).expect(409);
    const replaced = (await auth().patch(root + '/finance').send({ version: current.version, defaultBankId: second.id }).expect(200)).body.data;
    expect(replaced).toMatchObject({ defaultBankId: second.id, advanceValue: '12.50' });
    await auth().patch(root + '/bank-accounts/' + first.id).send({ version: updated.version, status: 'INACTIVE' }).expect(200);
    const audits = (await auth().get(root + '/audit?limit=100').expect(200)).body.data;
    expect(JSON.stringify(audits)).not.toMatch(/0000111122223333|fixture@example|ABCDE1234F/);
  });

  it('rolls back a settings write when audit persistence fails', async () => {
    const mock = jest.spyOn(app.get(SettingsStoreService), 'audit').mockRejectedValueOnce(new Error('Synthetic audit failure'));
    try {
      await auth().post(root + '/payment-methods').send({ code: 'AUDIT_' + suffix, name: 'Audit probe', kind: 'CARD' }).expect(500);
      expect(await db.paymentMethod.count({ where: { code: 'AUDIT_' + suffix } })).toBe(0);
    } finally { mock.mockRestore(); }
  });

  it('fails closed on unavailable scanning and preserves a verified private current logo', async () => {
    const upload = () => auth().post(root + '/branding/logo').attach('file', logo, { filename: 'logo.png', contentType: 'image/png' });
    const initial = await db.media.count({ where: { uploadedById: actorId, storageKey: { startsWith: 'organization/logo/' } } });
    await upload().expect(503);
    enabled = true;
    status = 'PENDING';
    await upload().expect(503);
    status = 'INFECTED';
    await upload().expect(400);
    expect(await db.media.count({ where: { uploadedById: actorId, storageKey: { startsWith: 'organization/logo/' } } })).toBe(initial);
    status = 'CLEAN';
    const first = (await upload().expect(201)).body.data;
    const profile = (await auth().get(root + '/profile').expect(200)).body.data;
    await auth().post(root + '/branding/logo/' + first.id + '/promote').send({ version: profile.version }).expect(200);
    await auth().get(root + '/experience/logo').expect(200).expect('Content-Type', /image\/png/);
    await send().get(root + '/experience/logo').expect(401);
    const second = (await upload().expect(201)).body.data;
    enabled = false;
    await auth().post(root + '/branding/logo/' + second.id + '/promote').send({ version: profile.version + 1 }).expect(503);
    await auth().get(root + '/experience/logo').expect(200);
    expect((await db.organizationProfile.findUniqueOrThrow({ where: { id: 1 } })).logoId).toBe(first.id);
    enabled = true;
    status = 'INFECTED';
    await auth().post(root + '/branding/logo/' + first.id + '/promote').send({ version: profile.version + 1 }).expect(400);
    await auth().get(root + '/experience/logo').expect(404);
    const asset = await db.organizationBrandAsset.findUniqueOrThrow({ where: { id: first.id }, include: { media: true } });
    expect(asset.media.scanStatus).toBe('INFECTED');
  });
});
