import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { AuditService } from '../src/common/audit/audit.service';
import { clientPermissions as p } from '../src/modules/clients/constants/client-permissions.constants';
import { createTaskTestUser } from './e2e/session-fixtures';
import { createPhase83Fixture } from './phase83-fixture';

describe('Phase 8.5 Client Management', () => {
  let f: Awaited<ReturnType<typeof createPhase83Fixture>>;
  const root = '/api/clients';
  const gstin = () => '27ABCDE' + String(Math.floor(Math.random() * 10000)).padStart(4, '0') + 'F1Z5';
  const body = (overrides = {}) => ({
    type: 'INDIVIDUAL', displayName: 'Phase85 ' + randomUUID().slice(0, 8),
    individualName: 'Example Client', departmentId: f.valid.departmentId, ...overrides,
  });
  const create = async (overrides = {}) => (await f.api().post(root).send(body(overrides)).expect(201)).body.data;

  beforeAll(async () => {
    f = await createPhase83Fixture();
    for (const code of Object.values(p)) await f.grant(f.manager.id, code);
    await f.prisma.employeeProfile.create({ data: { userId: f.scoped.id } });
  });
  afterAll(() => f?.app.close());

  it('creates independent clients and scopes duplicate contact warnings', async () => {
    const email = randomUUID() + '@example.invalid';
    const first = await create({ email: email.toUpperCase(), phone: '9876501023' });
    const second = await create({ email });
    expect(first).toMatchObject({ email, phone: '+919876501023', code: expect.stringMatching(/^CLT\d+$/) });
    expect(second.code).not.toBe(first.code);
    expect(second.duplicates).toEqual([{ id: first.id, code: first.code, displayName: first.displayName }]);
    expect(await f.prisma.client.findUniqueOrThrow({ where: { id: first.id } })).not.toHaveProperty('clientProfileId');
    const scoped = f.api(f.scoped.token);
    await f.grant(f.scoped.id, p.view, 'OWN');
    await f.grant(f.scoped.id, p.create, 'OWN');
    expect((await scoped.post(root).send(body({ email })).expect(201)).body.data.duplicates).toEqual([]);
  });

  it('requires a company name and reserves normalized GSTIN after archive', async () => {
    const tax = gstin();
    await f.api().post(root).send(body({ type: 'COMPANY' })).expect(400);
    const company = await create({ type: 'COMPANY', legalName: 'Example Legal', gstin: tax.toLowerCase() });
    expect(company.gstin).toBe(tax);
    await f.api().delete(root + '/' + company.id).expect(200);
    await f.api().post(root).send(body({ type: 'COMPANY', legalName: 'Second Legal', gstin: tax })).expect(409);
    await f.api().get(root + '/' + company.id).expect(404);
    await f.api().get(root + '/' + company.id).query({ archived: true }).expect(200);
    await f.api().post(root + '/' + company.id + '/restore').expect(200);
  });

  it('atomically replaces contact and address slots and rejects conflicting restore', async () => {
    const client = await create();
    const contacts = root + '/' + client.id + '/contacts';
    const results = await Promise.all(['First', 'Second'].map(name =>
      f.api().post(contacts).send({ name, isPrimary: true }).expect(201)));
    expect(await f.prisma.clientContact.count({ where: { clientId: client.id, isPrimary: true } })).toBe(1);
    const winner = await f.prisma.clientContact.findFirstOrThrow({ where: { clientId: client.id, isPrimary: true } });
    await f.api().delete(contacts + '/' + winner.id).expect(200);
    const other = results.map(item => item.body.data.id).find(id => id !== winner.id);
    await f.api().patch(contacts + '/' + other).send({ isPrimary: true }).expect(200);
    await f.api().post(contacts + '/' + winner.id + '/restore').expect(409);
    const addresses = root + '/' + client.id + '/addresses';
    const address = { label: 'Office', line1: 'Example street', city: 'Example city', country: 'India' };
    await f.api().post(addresses).send({ ...address, defaultBilling: true }).expect(400);
    for (const label of ['First', 'Second'])
      await f.api().post(addresses).send({ ...address, label, billing: true, shipping: true,
        isPrimary: true, defaultBilling: true, defaultShipping: true }).expect(201);
    const items = (await f.api().get(addresses).expect(200)).body.data.items;
    expect(items.filter((item: { defaultBilling: boolean }) => item.defaultBilling)).toHaveLength(1);
    expect(items.filter((item: { defaultShipping: boolean }) => item.defaultShipping)).toHaveLength(1);
    expect(items.filter((item: { isPrimary: boolean }) => item.isPrimary)).toHaveLength(1);
  });

  it('gates assignment against employee eligibility, department scope, and DENY', async () => {
    const client = await create();
    const resource = root + '/' + client.id;
    await f.api().post(resource + '/assignments').send({ employeeId: f.stranger.id }).expect(400);
    await f.api().post(resource + '/assignments').send({ employeeId: f.scoped.id, isManager: true }).expect(201);
    await f.api().post(resource + '/assignments').send({ employeeId: f.scoped.id }).expect(409);
    await f.api().patch(resource + '/department').send({ departmentId: f.other.id }).expect(409);
    const scoped = f.api(f.scoped.token);
    await f.grant(f.scoped.id, p.view, 'ASSIGNED');
    await scoped.get(resource).expect(200);
    const outside = await create({ departmentId: f.other.id });
    await scoped.get(root + '/' + outside.id).expect(404);
    await f.grant(f.scoped.id, p.view, 'DEPARTMENT');
    await scoped.get(resource).expect(200);
    await scoped.get(root + '/' + outside.id).expect(404);
    await f.grant(f.scoped.id, p.view, 'ALL', 'DENY');
    await scoped.get(resource).expect(403);
  });

  it('keeps Clients independent through archive and restore and rejects the retired login surface', async () => {
    const [first, second] = await Promise.all([create(), create()]);
    const resource = root + '/' + first.id;
    const account = await createTaskTestUser(f.prisma, f.app.get(JwtService), 'Client85', 'CLIENT', f.valid.departmentId);
    const at = new Date();
    await f.prisma.legacyClientProfileArchive.create({ data: { id: account.id, userId: account.id, createdAt: at, updatedAt: at } });
    await f.api().get(resource + '/accounts').expect(404);
    await f.api().get(resource + '/login').expect(404);
    await f.api().put(resource + '/login').send({ userId: account.id }).expect(404);
    await f.api().put(root + '/' + second.id + '/login').send({ userId: account.id }).expect(404);
    await f.api().delete(resource + '/login').expect(404);
    await f.grant(account.id, p.view);
    await f.api(account.token).get(resource).expect(401);
    await f.api().delete(resource).expect(200);
    await f.api().post(resource + '/restore').expect(200);
    expect(await f.prisma.legacyClientProfileArchive.findUnique({ where: { id: account.id } })).toMatchObject({ userId: account.id });
    expect(await f.prisma.client.findUniqueOrThrow({ where: { id: first.id } })).not.toHaveProperty('clientProfileId');
  });

  it('preserves nested history and keeps archived or inactive clients out of selection', async () => {
    const [first, other] = await Promise.all([create(), create()]);
    const resource = root + '/' + first.id;
    const contact = (await f.api().post(resource + '/contacts').send({ name: 'Contact' }).expect(201)).body.data;
    await f.api().patch(root + '/' + other.id + '/contacts/' + contact.id).send({ name: 'Wrong parent' }).expect(404);
    await f.api().delete(resource + '/contacts/' + contact.id).expect(200);
    await f.api().patch(resource + '/status').send({ status: 'INACTIVE' }).expect(200);
    expect((await f.api().get(root + '/lookup').query({ search: first.code }).expect(200)).body.data.items).toEqual([]);
    await f.api().delete(resource).expect(200);
    await f.api().get(resource + '/contacts').expect(404);
    const historical = await f.api().get(resource + '/contacts').query({ archived: true, archivedClient: true }).expect(200);
    expect(historical.body.data.items[0].deletedAt).toBeTruthy();
    await f.api().post(resource + '/restore').expect(200);
    expect((await f.api().get(resource + '/contacts').expect(200)).body.data.items).toEqual([]);
  });

  it('commits activities and rolls back a mutation if its audit write fails', async () => {
    const client = await create();
    const resource = root + '/' + client.id;
    await f.api().post(resource + '/activities').send({ type: 'CALL', description: 'Example client call' }).expect(201);
    const activities = await f.api().get(resource + '/activities').expect(200);
    expect(activities.body.data.items).toEqual(expect.arrayContaining([expect.objectContaining({ action: 'CALL' })]));
    const audit = jest.spyOn(f.app.get(AuditService), 'sanitizeData').mockImplementation(() => { throw new Error('Audit unavailable'); });
    try {
      await f.api().patch(resource).send({ displayName: 'Must roll back' }).expect(500);
      expect((await f.prisma.client.findUniqueOrThrow({ where: { id: client.id } })).displayName).toBe(client.displayName);
    } finally { audit.mockRestore(); }
  });
});
