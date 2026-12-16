import { randomInt } from 'node:crypto';
import request from 'supertest';
import { createPhase83Fixture, freePlan } from './phase83-fixture';

const root = '/api/leads';
const phone = () => String(randomInt(9100000000, 9699999999));
type Fixture = Awaited<ReturnType<typeof createPhase83Fixture>>;
type Offering = Awaited<ReturnType<Fixture['create']>>;

describe('Lead catalog classification and duplicate protection', () => {
  let f: Fixture;
  let first: Offering;
  let second: Offering;
  let course: Offering;
  let development: Offering;
  let plan: string;
  let alternatePlan: string;
  let otherPlan: string;
  let coursePlan: string;

  const idPath = (id: string) => root + '/' + id;
  const add = (number: string, refs: Record<string, unknown> = {}, token?: string) =>
    f.api(token).post(root).send({ leadName: 'Phase 8.6 test enquiry', phone: number, ...refs });
  const lookup = (resource: string) => root + '/catalog/' + resource;
  const offer = (item = first) => ({ serviceOfferingId: item.id });

  async function internshipPlan(offering: Offering, title: string, fields: Record<string, unknown> = {}) {
    const base = f.root + '/' + offering.id + '/plans';
    const response = await f.api().post(base).send({ ...freePlan, title, ...fields }).expect(201);
    const id = response.body.data.id as string;
    await f.api().patch(base + '/' + id + '/status').send({ status: 'ACTIVE' }).expect(200);
    return id;
  }

  beforeAll(async () => {
    f = await createPhase83Fixture();
    for (const action of ['create', 'view', 'update', 'delete', 'restore', 'qualify', 'export', 'import', 'convert']) {
      await f.grant(f.manager.id, 'leads.' + action);
    }
    first = await f.create();
    second = await f.create({ title: f.valid.title + ' second', departmentId: f.other.id });
    await f.api().patch(f.root + '/' + first.id + '/status').send({ status: 'ACTIVE' }).expect(200);
    await f.api().patch(f.root + '/' + second.id + '/status').send({ status: 'ACTIVE' }).expect(200);
    plan = await internshipPlan(first, 'Free');
    alternatePlan = await internshipPlan(first, 'Stipend', {
      financialType: 'STIPEND_BASED', stipendAmount: '1000.25', stipendFrequency: 'MONTHLY',
    });
    otherPlan = await internshipPlan(second, 'Second offering plan');
    const { title, categoryId, departmentId } = f.valid;
    const courses = '/api/catalog/courses';
    course = (await f.api().post(courses).send({
      title: title + ' course', categoryId, departmentId, courseMode: 'ONLINE',
    }).expect(201)).body.data;
    await f.api().patch(courses + '/' + course.id + '/status').send({ status: 'ACTIVE' }).expect(200);
    const plans = courses + '/' + course.id + '/plans';
    coursePlan = (await f.api().post(plans).send({
      title: 'Course plan', mode: 'ONLINE', durationUnit: 'WEEK', durationValue: 2,
      fee: '100', registrationFee: '10', currency: 'INR',
    }).expect(201)).body.data.id;
    await f.api().patch(plans + '/' + coursePlan + '/status').send({ status: 'ACTIVE' }).expect(200);
    development = (await f.api().post('/api/catalog/offerings').send({
      title: title + ' development', categoryId, departmentId, pricingModel: 'CUSTOM_QUOTE',
      technologyIds: [f.technology.id],
    }).expect(response => {
      if (response.status !== 201) throw new Error('Development fixture: ' + JSON.stringify(response.body));
    })).body.data;
    await f.api().patch('/api/catalog/offerings/' + development.id + '/status').send({ status: 'ACTIVE' }).expect(200);
  }, 45000);

  afterAll(async () => { await f?.app.close(); });

  it('retains legacy unclassified protection and allows distinct scopes for a normalized phone', async () => {
    const number = phone();
    expect((await add(number).expect(201)).body.data.businessType).toBeNull();
    await add('+91 ' + number, { status: 'LOST' }).expect(409);
    const category = (await add(number, { serviceCategoryId: f.valid.categoryId }).expect(201)).body.data;
    expect(category).toMatchObject({ businessType: null, serviceCategoryId: f.valid.categoryId });
    await add(number, { serviceCategoryId: f.valid.categoryId }).expect(409);
    await add(number, { ...offer(), offeringPlanId: plan }).expect(201);
    await add('+91 ' + number, { ...offer(), offeringPlanId: alternatePlan }).expect(409);
    await add(number, { ...offer(second), offeringPlanId: otherPlan }).expect(201);
    const result = (await f.api().get(root).query({ search: number, businessType: 'INTERNSHIP', limit: 1 })
      .expect(200)).body.data;
    expect(result.items).toHaveLength(1);
    expect(result.pagination.total).toBe(2);
  });

  it('rejects mismatched relationships and provides pricing context for eligible plans', async () => {
    const unrelated = await f.prisma.serviceCategory.create({
      data: { code: '86-' + phone(), name: 'Different category', createdById: f.manager.id },
    });
    await add(phone(), { ...offer(), serviceCategoryId: unrelated.id }).expect(400);
    await add(phone(), { ...offer(), offeringPlanId: otherPlan }).expect(400);
    await add(phone(), { offeringPlanId: plan }).expect(400);
    await add(phone(), { ...offer(development), offeringPlanId: coursePlan }).expect(400);
    const courseLead = (await add(phone(), { ...offer(course), offeringPlanId: coursePlan }).expect(201)).body.data;
    const context = (await f.api().get(idPath(courseLead.id)).expect(200)).body.data;
    expect(context).toMatchObject({
      businessType: 'COURSE',
      offeringPlan: { durationValue: 2, mode: 'ONLINE', pricing: { finalPayableAmount: '110.00', currency: 'INR' } },
    });
    const internship = (await add(phone(), { ...offer(), offeringPlanId: alternatePlan }).expect(201)).body.data;
    expect((await f.api().get(idPath(internship.id)).expect(200)).body.data.offeringPlan).toMatchObject({
      financialType: 'STIPEND_BASED', stipendAmount: '1000.25', pricing: { finalPayableAmount: '0.00' },
    });
    const devLead = (await add(phone(), { ...offer(development), requirementDescription: 'Build a portal' }).expect(201)).body.data;
    expect((await f.api().get(idPath(devLead.id)).expect(200)).body.data).toMatchObject({
      businessType: 'DEVELOPMENT', requirementDescription: 'Build a portal',
      serviceOffering: { pricingModel: 'CUSTOM_QUOTE', technologies: [{ technology: { id: f.technology.id } }] },
    });
  });

  it('handles concurrent writes, phone changes, negotiation changes, reopens and restores atomically', async () => {
    const number = phone();
    const results = await Promise.all([add(number, { ...offer(), offeringPlanId: plan }), add(number, offer())]);
    expect(results.map(response => response.status).sort()).toEqual([201, 409]);
    const original = results.find(response => response.status === 201)!.body.data;
    const originalPath = idPath(original.id);
    await f.api().put(originalPath).send({ offeringPlanId: alternatePlan }).expect(200);
    const move = (await add(number, offer(second)).expect(201)).body.data;
    await f.api().put(idPath(move.id)).send(offer()).expect(409);
    const other = (await add(phone(), offer()).expect(201)).body.data;
    await f.api().put(idPath(other.id)).send({ phone: number }).expect(409);
    await f.api().post(originalPath + '/status').send({ status: 'LOST', lostReason: 'Delayed' }).expect(200);
    const successor = (await add(number, offer()).expect(201)).body.data;
    await f.api().post(originalPath + '/status').send({ status: 'NEW' }).expect(409);
    await f.api().post(originalPath + '/qualify').send({ qualificationStatus: 'QUALIFIED' }).expect(409);
    await f.api().delete(idPath(successor.id)).expect(200);
    await f.api().put(originalPath).send({ status: 'NEW' }).expect(200);
    await f.api().post(idPath(successor.id) + '/restore').expect(409);
    await f.api().post(originalPath + '/status').send({ status: 'CONVERTED' }).expect(400);
    const audit = await f.prisma.auditLog.findMany({ where: { entityId: original.id, action: 'UPDATE' } });
    expect(audit.some(row => (row.newValues as { offeringPlanId?: string })?.offeringPlanId === alternatePlan)).toBe(true);
    expect((await f.api().get(originalPath).expect(200)).body.data.status).toBe('NEW');
  });

  it('preserves archived catalog references and serializes new enquiry creation with archival', async () => {
    const item = await f.create({ title: f.valid.title + ' archived race' });
    const path = f.root + '/' + item.id;
    await f.api().patch(path + '/status').send({ status: 'ACTIVE' }).expect(200);
    const existing = (await add(phone(), offer(item)).expect(201)).body.data;
    const [deleted, raced] = await Promise.all([f.api().delete(path), add(phone(), offer(item))]);
    expect(deleted.status).toBe(200);
    expect([201, 400]).toContain(raced.status);
    await add(phone(), offer(item)).expect(400);
    await f.api().put(idPath(existing.id)).send({ requirementDescription: 'Preserve original selection' }).expect(200);
    expect((await f.api().get(idPath(existing.id)).expect(200)).body.data.serviceOffering).toMatchObject({
      id: item.id, deletedAt: expect.any(String),
    });
    const results = (await f.api().get(lookup('offerings')).query({ search: item.code }).expect(200)).body.data;
    expect(results.items).toEqual([]);
    expect(results.pagination.total).toBe(0);
  });

  it('enforces lead scope, catalog scope and explicit deny without identifying inaccessible duplicates', async () => {
    const token = f.scoped.token;
    await f.grant(f.scoped.id, 'leads.view', 'DEPARTMENT');
    await f.grant(f.scoped.id, 'leads.update', 'DEPARTMENT');
    await f.grant(f.scoped.id, 'leads.create', 'OWN');
    await f.grant(f.scoped.id, 'catalog.select', 'DEPARTMENT');
    const number = phone();
    const hidden = (await add(number, { ...offer(), departmentId: f.other.id }).expect(201)).body.data;
    await f.api(token).get(idPath(hidden.id)).expect(404);
    await f.api(token).put(idPath(hidden.id)).send(offer()).expect(404);
    const duplicate = await add(number, offer(), token).expect(409);
    expect(JSON.stringify(duplicate.body)).not.toContain(hidden.id);
    await add(phone(), offer(second), token).expect(400);
    const lookupResponse = (await f.api(token).get(lookup('offerings')).query({ search: second.code }).expect(200)).body.data;
    expect(lookupResponse.items).toEqual([]);
    await f.grant(f.scoped.id, 'catalog.select', 'ALL', 'DENY');
    await f.api(token).get(lookup('categories')).expect(403);
    await add(phone(), offer(), token).expect(403);
    await add(phone(), {}, token).expect(201);
    await f.grant(f.scoped.id, 'leads.view', 'ALL', 'DENY');
    await f.api(token).get(root).expect(403);
  });

  it('keeps public acknowledgements generic and only admits allowlisted catalog entries', async () => {
    const prior = process.env.LEAD_PUBLIC_OFFERING_CODES;
    const priorPlans = process.env.LEAD_PUBLIC_PLAN_CODES;
    process.env.LEAD_PUBLIC_OFFERING_CODES = first.code;
    process.env.LEAD_PUBLIC_PLAN_CODES = (await f.prisma.offeringPlan.findUniqueOrThrow({ where: { id: plan } })).code;
    try {
      const number = phone();
      const submit = (fields = {}) => request(f.app.getHttpServer()).post(root + '/public/inquire')
        .send({ name: 'Public enquiry', phone: number, ...fields });
      const unclassified = await submit().expect(201);
      const classified = await submit(offer()).expect(201);
      const duplicate = await submit({ ...offer(), offeringPlanId: plan }).expect(201);
      expect(classified.body).toEqual(unclassified.body);
      expect(duplicate.body).toEqual(classified.body);
      await submit(offer(second)).expect(400);
      await submit({ ...offer(), offeringPlanId: alternatePlan }).expect(400);
      const persisted = (await f.api().get(root).query({ search: number }).expect(200)).body.data.items;
      expect(persisted).toHaveLength(2);
      expect(persisted.every((row: { assignedToId: string | null }) => row.assignedToId === null)).toBe(true);
    } finally {
      if (prior === undefined) delete process.env.LEAD_PUBLIC_OFFERING_CODES;
      else process.env.LEAD_PUBLIC_OFFERING_CODES = prior;
      if (priorPlans === undefined) delete process.env.LEAD_PUBLIC_PLAN_CODES;
      else process.env.LEAD_PUBLIC_PLAN_CODES = priorPlans;
    }
  });

  it('accepts legacy spreadsheet rows and validates new fields per row in preview and commit', async () => {
    const number = phone();
    const rows = [
      { name: 'Old-format import', contact: number, course: 'Legacy description', feedback2: 'Old metadata' },
      { name: 'Offering import', contact: number, ...offer(), offeringPlanId: plan },
      { name: 'Duplicate import', contact: number, ...offer(), offeringPlanId: alternatePlan },
      { name: 'Bad plan import', contact: phone(), ...offer(), offeringPlanId: otherPlan },
      { name: 'Malformed ID import', contact: phone(), serviceOfferingId: 'not an id!' },
    ];
    const submit = (dryRun: boolean) => f.api().post(root + '/import').send({ dryRun, rows });
    const preview = (await submit(true).expect(201)).body.data;
    expect(preview).toMatchObject({ validCount: 2, errorCount: 3 });
    expect(preview.errors.map((error: { rowIndex: number }) => error.rowIndex)).toEqual([3, 4, 5]);
    const imported = (await submit(false).expect(201)).body.data;
    expect(imported).toMatchObject({ importedCount: 2, failedCount: 3 });
    const csv = (await f.api().get(root + '/export').expect(200)).text;
    expect(csv.split('\n')[0]).toMatch(/Business Type,Service Category ID,Service Offering ID,Offering Plan ID$/);
    expect(csv).toContain('Legacy description');
    expect(csv).toContain('Old metadata');
    expect(csv).toContain(plan);
  });
});
