import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import { PrismaService } from '../src/database/prisma.service';
import { NumberedDocumentType, type DocumentType } from '../src/generated/prisma/enums';
import { documentPermissions } from '../src/modules/settings/documents/constants/document-permissions.constants';
import { DocumentNumberingService } from '../src/modules/settings/documents/services/document-numbering.service';
import { SettingsStoreService } from '../src/modules/settings/services/settings-store.service';
import { createFixtureSession, createTaskTestUser } from './e2e/session-fixtures';

const root = '/api/settings/documents';
const policy = { prefix: 'QT9', separator: '/', padding: 4, yearFormat: 'SHORT_RANGE', resetPolicy: 'FINANCIAL_YEAR' };
const beforeRollover = new Date('2027-03-31T18:29:59.999Z');
const afterRollover = new Date('2027-03-31T18:30:00.000Z');

describe('Phase 9.2 document configuration on isolated MySQL', () => {
  let app: INestApplication;
  let db: PrismaService;
  let token: string;
  const client = () => request(app.getHttpServer());
  const auth = () => request.agent(app.getHttpServer()).set('Authorization', 'Bearer ' + token);
  const update = (type: DocumentType, body: object) => auth().patch(root + '/numbering/' + type).send(body);
  const preview = (documentType: DocumentType, asOf = '2027-04-01') => auth().post(root + '/preview').send({ documentType, asOf });
  const allocate = (type: DocumentType, key: string, at = afterRollover) =>
    db.$transaction(tx => app.get(DocumentNumberingService).allocate(tx, type, key, at), { isolationLevel: 'ReadCommitted', timeout: 10000 });

  beforeAll(async () => {
    assert.match(process.env.DB_NAME ?? '', /^slash_legacy_test_phase92_fresh_[a-f0-9]{10}$/);
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    app.useGlobalInterceptors(new TransformInterceptor());
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.listen(0, '127.0.0.1');
    db = app.get(PrismaService);
    const actor = await db.user.findFirstOrThrow({ where: { userType: { code: 'SUPER_ADMIN' }, status: 'ACTIVE' } });
    token = (await createFixtureSession(db, app.get(JwtService), {
      sub: actor.id, email: actor.email, userCode: actor.userCode, userType: 'SUPER_ADMIN',
    })).token;
  });

  afterAll(async () => {
    delete process.env.SLASH_SETTINGS_KEYS;
    delete process.env.SLASH_SETTINGS_KEY_VERSION;
    await app?.close();
  });

  it('lists all supported sample policies, validates settings and never consumes a number in preview', async () => {
    const first = (await auth().get(root + '/numbering').expect(200)).body.data;
    expect(first.map((row: { documentType: string }) => row.documentType).sort())
      .toEqual(Object.values(NumberedDocumentType).sort());
    expect(first.every((row: { configured: boolean }) => !row.configured)).toBe(true);
    await preview('QUOTATION', '2027-02-29').expect(400);
    const pre = (await preview('QUOTATION').expect(200)).body.data;
    expect(pre).toMatchObject({ number: 'QT/2027-28/0001', configured: false, businessDate: '2027-04-01' });
    expect((await preview('QUOTATION').expect(200)).body.data).toEqual(pre);
    expect(await db.organizationDocumentNumber.count()).toBe(0);
    expect(await db.businessCodeSequence.count({ where: { prefix: { startsWith: 'DOC-' } } })).toBe(0);
    await update('QUOTATION', { ...policy, version: 0, prefix: 'QT/INV' }).expect(400);
    await update('QUOTATION', { ...policy, version: 0, separator: ':' }).expect(400);
    await update('QUOTATION', { ...policy, version: 0, yearFormat: 'NONE' }).expect(400);
    await update('QUOTATION', { ...policy, version: 0, padding: 11 }).expect(400);
    const saved = (await update('QUOTATION', { ...policy, version: 0 }).expect(200)).body.data;
    expect(saved).toMatchObject({ configured: true, version: 1 });
    await expect(allocate('PROJECT', 'fixture-unconfigured')).rejects.toThrow('Configure this document numbering policy');
    await update('QUOTATION', { ...policy, version: 0 }).expect(412);
    await auth().post(root + '/allocate').send({ documentType: 'QUOTATION' }).expect(404);
  });

  it('allocates unique numbers concurrently with an exact Kolkata rollover and idempotent retries', async () => {
    const first = await allocate('QUOTATION', 'fixture-prior-fy', beforeRollover);
    expect(first.number).toBe('QT9/2026-27/0001');
    const simultaneous = await Promise.all(Array.from({ length: 8 }, (_, index) => allocate('QUOTATION', 'fixture-' + index)));
    expect(simultaneous.map(row => row.number).sort()).toEqual(
      Array.from({ length: 8 }, (_, i) => 'QT9/2027-28/' + String(i + 1).padStart(4, '0')));
    const repeated = await Promise.all([allocate('QUOTATION', 'fixture-same'), allocate('QUOTATION', 'fixture-same')]);
    expect(repeated[0]).toEqual(repeated[1]);
    expect(repeated[0].number).toBe('QT9/2027-28/0009');
    const peek = (await preview('QUOTATION').expect(200)).body.data;
    expect(peek.number).toBe('QT9/2027-28/0010');
    await expect(db.$transaction(async tx => {
      await app.get(DocumentNumberingService).allocate(tx, 'QUOTATION', 'fixture-rollback', afterRollover);
      throw new Error('Simulated document rollback');
    }, { isolationLevel: 'ReadCommitted' })).rejects.toThrow('Simulated document rollback');
    expect(await db.organizationDocumentNumber.count({ where: { issuanceKey: 'fixture-rollback' } })).toBe(0);
    expect((await preview('QUOTATION').expect(200)).body.data.number).toBe(peek.number);
  });

  it('preserves issued numbers, reserves historical prefixes across types and supports a continuous policy', async () => {
    await update('QUOTATION', { ...policy, version: 1, resetPolicy: 'NEVER' }).expect(409);
    await update('QUOTATION', { ...policy, prefix: 'QUOT', version: 1 }).expect(200);
    await update('PROJECT', { ...policy, version: 0 }).expect(409);
    await update('CREDIT_NOTE', { ...policy, version: 0 }).expect(409);
    expect((await allocate('QUOTATION', 'fixture-prior-fy')).number).toBe('QT9/2026-27/0001');
    expect((await allocate('QUOTATION', 'fixture-reformatted')).number).toBe('QUOT/2027-28/0010');
    await update('PAYMENT_RECEIPT', { ...policy, prefix: 'RECEIPT', yearFormat: 'NONE', resetPolicy: 'NEVER', version: 0 }).expect(200);
    expect((await allocate('PAYMENT_RECEIPT', 'receipt-before', beforeRollover)).number).toBe('RECEIPT/0001');
    expect((await allocate('PAYMENT_RECEIPT', 'receipt-after', afterRollover)).number).toBe('RECEIPT/0002');
    const concurrent = await Promise.all([
      update('PROPOSAL', { ...policy, prefix: 'PROP1', version: 0 }), update('PROPOSAL', { ...policy, prefix: 'PROP2', version: 0 }),
    ]);
    expect(concurrent.map(row => row.status).sort()).toEqual([200, 412]);
  });

  it('uses configured defaults and overrides while keeping preview banking masked and writes auditable', async () => {
    process.env.SLASH_SETTINGS_KEY_VERSION = 'test';
    process.env.SLASH_SETTINGS_KEYS = JSON.stringify({ test: randomBytes(32).toString('base64') });
    const base = '/api/settings';
    const number = '0000111122223399';
    const bank = (await auth().post(base + '/bank-accounts').send({ holder: 'Fixture holder', bank: 'Fixture bank',
      branch: 'Fixture branch', ifsc: 'TEST0123456', accountNumber: number, upi: 'fixture@sample' }).expect(201)).body.data;
    const terms = (await auth().post(base + '/payment-terms').send({ code: 'DOCUMENT_NET30', name: 'Fixture Net 30', dueDays: 30 }).expect(201)).body.data;
    const finance = (await auth().get(base + '/finance').expect(200)).body.data;
    await auth().patch(base + '/finance').send({ version: finance.version, defaultTermsId: terms.id, defaultBankId: bank.id,
      advanceMode: 'PERCENT', advanceValue: '12.25', fiscalMonth: 7, fiscalDay: 1 }).expect(200);
    const quotation = root + '/preferences/QUOTATION';
    const invoice = root + '/preferences/INVOICE';
    expect((await auth().get(quotation).expect(200)).body.data).toMatchObject({ version: 0, validityDays: 30, advanceMode: 'INHERIT' });
    await auth().patch(quotation).send({ version: 0, validityDays: 0 }).expect(400);
    await auth().patch(quotation).send({ version: 0, advanceMode: 'PERCENT', advanceValue: '100.01' }).expect(400);
    await auth().patch(quotation).send({ version: 0, bankAccountId: bank.id }).expect(400);
    await auth().patch(quotation).send({ version: 0, validityDays: 42, terms: 'Fixture quote terms', signatory: 'Sales manager' }).expect(200);
    await auth().patch(invoice).send({ version: 0, bankAccountId: 'invalidid' }).expect(409);
    await auth().patch(invoice).send({ version: 0, footer: 'Fixture invoice footer', bankAccountId: bank.id,
      taxDisplay: 'ITEMIZED', showBranding: false }).expect(200);
    const quote = (await preview('QUOTATION').expect(200)).body.data;
    expect(quote.number).toBe('QUOT/2027-28/0011');
    expect(quote.preferences).toMatchObject({ validityDays: 42, advanceValue: '12.25', paymentTerms: { id: terms.id }, bank: null });
    const bill = (await preview('INVOICE').expect(200)).body.data;
    expect(bill.preferences).toMatchObject({ taxDisplay: 'ITEMIZED', showBranding: false,
      paymentTerms: { id: terms.id }, bank: { accountMask: '••••3399' } });
    const options = (await auth().get(root + '/options').expect(200)).body.data;
    const audit = (await auth().get(base + '/audit?limit=100').expect(200)).body.data;
    expect(audit.items.some((row: { entityType: string }) => row.entityType === 'DOCUMENT_PREFERENCE')).toBe(true);
    expect(JSON.stringify({ quote, bill, options, audit })).not.toMatch(new RegExp(number + '|fixture@sample|accountSecret|panSecret'));
    expect(JSON.stringify(audit)).not.toMatch(/Fixture quote terms|Fixture invoice footer|Sales manager/);
  });

  it('enforces internal account boundaries, ALL scope and DENY precedence', async () => {
    const jwt = app.get(JwtService);
    const employee = await createTaskTestUser(db, jwt, 'documents-employee', 'EMPLOYEE', undefined);
    const customer = await createTaskTestUser(db, jwt, 'documents-client', 'CLIENT', undefined);
    const code = documentPermissions.view;
    const permission = await db.permission.upsert({
      where: { code }, update: {},
      create: { code, module: 'settings', action: 'documents.view', name: 'View document settings' },
    });
    const role = 'DOC_TEST_' + randomBytes(5).toString('hex').toUpperCase();
    await db.role.create({ data: { code: role, name: role, permissions: { create: { permissionId: permission.id, dataScope: 'ALL' } },
      users: { create: { userId: employee.id } } } });
    const get = (key: string) => client().get(root + '/numbering').set('Authorization', 'Bearer ' + key);
    await client().get(root + '/numbering').expect(401);
    await get(employee.token).expect(200);
    await client().patch(root + '/numbering/PROJECT').set('Authorization', 'Bearer ' + employee.token)
      .send({ ...policy, version: 0, prefix: 'PROJECT' }).expect(403);
    await db.userPermission.create({ data: { userId: employee.id, permissionId: permission.id, effect: 'ALLOW', dataScope: 'OWN' } });
    await get(employee.token).expect(403);
    await db.userPermission.update({ where: { userId_permissionId: { userId: employee.id, permissionId: permission.id } }, data: { effect: 'DENY' } });
    await get(employee.token).expect(403);
    await db.userPermission.create({ data: { userId: customer.id, permissionId: permission.id, effect: 'ALLOW', dataScope: 'ALL' } });
    await get(customer.token).expect(401);
  });

  it('rolls back a new numbering policy when its mandatory audit fails', async () => {
    const rollback = jest.spyOn(app.get(SettingsStoreService), 'audit').mockRejectedValueOnce(new Error('Synthetic audit failure'));
    try {
      await update('CREDIT_NOTE', { ...policy, prefix: 'CREDIT', version: 0 }).expect(500);
      expect(await db.organizationDocumentNumbering.findUnique({ where: { documentType: 'CREDIT_NOTE' } })).toBeNull();
    } finally { rollback.mockRestore(); }
  });

  it('formats a January-start calendar fiscal year as a single year without allocating', async () => {
    const financePath = '/api/settings/finance';
    const finance = (await auth().get(financePath).expect(200)).body.data;
    await auth().patch(financePath).send({ version: finance.version, fiscalMonth: 1, fiscalDay: 1 }).expect(200);
    try {
      const result = (await preview('CREDIT_NOTE', '2027-01-01').expect(200)).body.data;
      expect(result.number).toBe('CN/2027/0001');
      expect(await db.businessCodeSequence.count({ where: { prefix: { startsWith: 'DOC-CN' } } })).toBe(0);
    } finally {
      await auth().patch(financePath).send({ version: finance.version + 1, fiscalMonth: finance.fiscalMonth, fiscalDay: finance.fiscalDay }).expect(200);
    }
  });
});
