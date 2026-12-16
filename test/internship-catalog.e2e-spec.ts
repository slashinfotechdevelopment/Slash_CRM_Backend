import { AuditService } from '../src/common/audit/audit.service';
import { catalogPermissions as p } from '../src/modules/catalog/services/catalog-access.service';
import { createPhase83Fixture, freePlan } from './phase83-fixture';

describe('Internship catalog with isolated MySQL', () => {
  let f: Awaited<ReturnType<typeof createPhase83Fixture>>;
  beforeAll(async () => { f = await createPhase83Fixture(); });
  afterAll(async () => { await f?.app.close(); });

  it('generates unique codes concurrently and exposes only selectable active internships and plans', async () => {
    const courses = await Promise.all(Array.from({ length: 3 }, () => f.create()));
    expect(new Set(courses.map(row => row.code)).size).toBe(3);
    const [active, draft] = courses;
    expect(active).toMatchObject({ status: 'DRAFT', code: expect.stringMatching(/^INT/) });
    await f.api().put(f.root + '/' + active.id + '/technologies').send({ technologyIds: [f.technology.id] }).expect(200);
    const rows = await f.api().get(f.root).query({ technologyId: f.technology.id, mode: 'HYBRID', limit: 1 }).expect(200);
    expect(rows.body.data.items).toHaveLength(1);
    const query = { search: f.valid.title, departmentId: f.valid.departmentId, sortBy: 'code', sortOrder: 'desc', limit: 1 };
    const first = (await f.api().get(f.root).query(query).expect(200)).body.data;
    const second = (await f.api().get(f.root).query({ ...query, page: 2 }).expect(200)).body.data;
    expect(first.pagination.total).toBeGreaterThanOrEqual(3);
    expect(first.items[0].id).not.toBe(second.items[0].id);
    const path = f.root + '/' + active.id;
    const planRows = await Promise.all(['One', 'Two'].map(title => f.api().post(path + '/plans').send({ ...freePlan, title }).expect(201)));
    expect(planRows[0].body.data.code).not.toBe(planRows[1].body.data.code);
    await f.api().get(f.root + '/' + draft.id + '/plans/' + planRows[0].body.data.id).expect(404);
    await f.api().patch(path + '/status').send({ status: 'ACTIVE' }).expect(200);
    const lookup = (await f.api().get('/api/catalog/lookups/internships').query({ search: active.code }).expect(200)).body.data;
    expect(lookup.items.map((row: { id: string }) => row.id)).toEqual([active.id]);
    await f.api().patch(path + '/plans/' + planRows[0].body.data.id + '/status').send({ status: 'ACTIVE' }).expect(200);
    const plans = (await f.api().get('/api/catalog/lookups/internships/' + active.id + '/plans').expect(200)).body.data;
    expect(plans.items).toHaveLength(1);
  });

  it('validates all financial types and preserves exact customer pricing and separate stipends', async () => {
    const { id } = await f.create();
    const route = f.root + '/' + id + '/plans';
    await f.api().post(route).send({ ...freePlan, fee: '0.01' }).expect(400);
    await f.api().post(route).send({ ...freePlan, registrationFee: '1' }).expect(400);
    await f.api().post(route).send({ ...freePlan, taxTreatment: 'EXCLUSIVE', taxRate: '18' }).expect(400);
    await f.api().post(route).send({ ...freePlan, financialType: 'STIPEND_BASED', stipendAmount: '0', stipendFrequency: 'WEEKLY' }).expect(400);
    await f.api().post(route).send({ ...freePlan, financialType: 'STIPEND_BASED', stipendAmount: '0.01' }).expect(400);
    const free = (await f.api().post(route).send(freePlan).expect(201)).body.data;
    expect(free.pricing.finalPayableAmount).toBe('0.00');
    const fee = (await f.api().post(route).send({
      ...freePlan, financialType: 'FEE_BASED', fee: '199.99', registrationFee: '25.25',
      discountType: 'PERCENT', discountValue: '50', taxTreatment: 'EXCLUSIVE', taxRate: '18',
    }).expect(201)).body.data;
    expect(fee.pricing.finalPayableAmount).toBe('147.78');
    await f.api().patch(route + '/' + fee.id).send({ financialType: 'FREE' }).expect(400);
    const stipend = (await f.api().patch(route + '/' + free.id).send({
      financialType: 'STIPEND_BASED', stipendAmount: '1000.25', stipendFrequency: 'MONTHLY',
    }).expect(200)).body.data;
    expect(stipend).toMatchObject({ stipendAmount: '1000.25', stipendFrequency: 'MONTHLY', pricing: { finalPayableAmount: '0.00' } });
    const filtered = (await f.api().get(route).query({ financialType: 'STIPEND_BASED' }).expect(200)).body.data;
    expect(filtered.items).toHaveLength(1);
  });

  it('preserves nested history through archive and restore and rolls back when auditing fails', async () => {
    const { id } = await f.create();
    const route = f.root + '/' + id;
    const plan = (await f.api().post(route + '/plans').send(freePlan).expect(201)).body.data;
    await f.api().delete(route).expect(409);
    await f.api().delete(route + '/plans/' + plan.id).expect(200);
    await f.api().delete(route).expect(200);
    await f.api().get(route).expect(404);
    await f.api().post(route + '/plans/' + plan.id + '/restore').expect(404);
    await f.api().get(f.root + '/archived/' + id).expect(200);
    await f.api().post(route + '/restore').expect(200);
    await f.api().get(route + '/plans/' + plan.id).expect(404);
    await f.api().post(route + '/plans/' + plan.id + '/restore').expect(200);
    const spy = jest.spyOn(f.app.get(AuditService), 'sanitizeData').mockImplementationOnce(() => { throw new Error('Fixture audit failure'); });
    try { await f.api().patch(route).send({ title: 'Should roll back' }).expect(500); }
    finally { spy.mockRestore(); }
    expect((await f.api().get(route).expect(200)).body.data.title).toBe(f.valid.title);
  });

  it('applies department scope and explicit deny to internship mutations', async () => {
    const [inside, outside] = await Promise.all([f.create(), f.create({ departmentId: f.other.id })]);
    await f.grant(f.scoped.id, p.internships, 'DEPARTMENT');
    const update = (id: string) => f.api(f.scoped.token).patch(f.root + '/' + id).send({ orientation: 'Updated' });
    await update(inside.id).expect(200);
    await update(outside.id).expect(404);
    await f.grant(f.scoped.id, p.internships, 'ALL', 'DENY');
    await update(inside.id).expect(403);
  });
});
