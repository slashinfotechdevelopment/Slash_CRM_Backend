import { dealPermissions as p } from '../src/modules/deals/constants/deal-permissions.constants';
import { clients, dealFixture, deals } from './deal-fixture';

describe('Deal Management through the isolated API', () => {
  let f: Awaited<ReturnType<typeof dealFixture>>;
  beforeAll(async () => { f = await dealFixture(); }, 45000);
  afterAll(async () => { await f?.app.close(); });

  it('creates direct Deals and preserves precise development and training prices', async () => {
    const client = await f.client('Pricing client');
    const preview = (await f.api().post(deals + '/preview').send(f.draft(f.course.id, {
      offeringPlanId: f.coursePlan.id,
    })).expect(200)).body.data;
    expect(preview).toMatchObject({ customerPayable: '118.00', currency: 'INR' });
    expect(await f.prisma.deal.count({ where: { clientId: client.id } })).toBe(0);
    const fixed = await f.addDeal(client.id);
    const hourly = await f.addDeal(client.id, f.hourly.id, { pricing: { estimatedHours: '2.50' } });
    const quote = await f.addDeal(client.id, f.custom.id, { pricing: { baseAmount: '1000.25' } });
    const course = await f.addDeal(client.id, f.course.id, { offeringPlanId: f.coursePlan.id });
    const free = await f.addDeal(client.id, f.internship.id, { offeringPlanId: f.free.id });
    const fee = await f.addDeal(client.id, f.internship.id, { offeringPlanId: f.fee.id });
    const stipend = await f.addDeal(client.id, f.internship.id, { offeringPlanId: f.stipend.id });
    const results = [fixed, hourly, quote, course, free, fee, stipend];
    expect(new Set(results.map(row => row.code)).size).toBe(7);
    expect(results.every(row => row.status === 'DRAFT' && row.sourceLeadId === null)).toBe(true);
    expect(fixed).toMatchObject({ pricingKind: 'FIXED', customerPayable: '350.5' });
    expect(hourly).toMatchObject({ hourlyRate: '19.99', estimatedHours: '2.5', customerPayable: '49.98' });
    expect(quote).toMatchObject({ pricingKind: 'CUSTOM_QUOTE', customerPayable: '1000.25' });
    expect(course).toMatchObject({
      baseAmount: '100', registrationFee: '10', discountAmount: '10', taxAmount: '18', customerPayable: '118',
      catalogSnapshot: { pricingKind: 'COURSE', durationValue: 3, deliveryMode: 'HYBRID' },
    });
    expect(free).toMatchObject({ pricingKind: 'FREE', customerPayable: '0', stipendAmount: null });
    expect(fee).toMatchObject({ pricingKind: 'FEE_BASED', customerPayable: '149.95' });
    expect(stipend).toMatchObject({ customerPayable: '0', stipendAmount: '1000.25', stipendFrequency: 'MONTHLY' });
    await f.api().post(deals).send({ clientId: client.id, ...f.draft(f.internship.id, {
      offeringPlanId: f.free.id, pricing: { baseAmount: '1.00' },
    }) }).expect(400);
    await f.api().post(deals).send({ clientId: client.id, ...f.draft(f.course.id, { offeringPlanId: f.fee.id }) }).expect(400);
    await f.api().post(deals).send({ clientId: client.id, ...f.draft(f.fixed.id, { offeringPlanId: f.coursePlan.id }) }).expect(400);
    const response = (await f.api().get(deals).query({ clientId: client.id, businessType: 'INTERNSHIP',
      limit: 2, sortBy: 'customerPayable', sortOrder: 'desc' }).expect(200)).body.data;
    expect(response.pagination.total).toBe(3);
    expect(response.items).toHaveLength(2);
    expect(response.items[0].id).toBe(fee.id);
  });

  it('keeps a confirmed snapshot across catalog changes, state transitions, archive and restore', async () => {
    const client = await f.client('Historical client');
    const item = await f.addDeal(client.id, f.course.id, { offeringPlanId: f.coursePlan.id, agreedScope: 'Three-week cohort' });
    const draft = await f.addDeal(client.id, f.course.id, { offeringPlanId: f.coursePlan.id });
    const url = deals + '/' + item.id;
    await f.api().delete(url).expect(409);
    await f.api().delete(clients + '/' + client.id).expect(409);
    await f.api().post(url + '/complete').send({}).expect(409);
    await f.api().patch(f.coursePlans + '/' + f.coursePlan.id).send({ fee: '150.00' }).expect(200);
    await f.api().patch(url + '/pricing').send({ baseAmount: '105' }).expect(200);
    const frozen = (await f.api().post(url + '/confirm').send({}).expect(200)).body.data.confirmationSnapshot;
    expect(frozen).toMatchObject({ customerPayable: '123.31', agreedScope: 'Three-week cohort' });
    await f.api().patch(url).send({ agreedScope: 'Overwrite' }).expect(409);
    await f.api().patch(url).send({ customerPayable: '0' }).expect(400);
    await f.api().patch(url + '/pricing').send({ baseAmount: '1.00' }).expect(409);
    await f.api().post(url + '/cancel').send({ reason: '   ' }).expect(400);
    await f.api().delete(f.coursePlans + '/' + f.coursePlan.id).expect(200);
    await f.api().post(deals + '/' + draft.id + '/confirm').send({}).expect(400);
    await f.api().post(deals + '/' + draft.id + '/cancel').send({ reason: 'Catalog plan archived' }).expect(200);
    await f.api().post(url + '/complete').send({}).expect(200);
    await f.api().post(url + '/cancel').send({ reason: 'Terminal' }).expect(409);
    await f.api().delete(clients + '/' + client.id).expect(200);
    expect((await f.api().get(url).expect(200)).body.data).toMatchObject({
      status: 'COMPLETED', client: { deletedAt: expect.any(String) }, confirmationSnapshot: frozen,
    });
    await f.api().delete(url).expect(200);
    await f.api().get(url).expect(404);
    const archive = (await f.api().get(deals + '/archived').query({ clientId: client.id }).expect(200)).body.data;
    expect(archive.pagination.total).toBe(1);
    const audit = (await f.api().get(url + '/audit').query({ archived: 'true' }).expect(200)).body.data.items;
    expect(audit.map((row: { action: string }) => row.action)).toEqual(expect.arrayContaining(['CREATE', 'STATUS_CHANGE', 'DELETE']));
    await f.api().post(url + '/restore').send({}).expect(200);
    expect((await f.api().get(url).expect(200)).body.data).toMatchObject({ status: 'COMPLETED', confirmationSnapshot: frozen });
  });

  it('enforces explicit denial, ownership, department, destination and pricing permissions', async () => {
    const client = await f.client('Scoped Client');
    const local = await f.addDeal(client.id, f.fixed.id, { assignedToId: f.scoped.id });
    const outside = await f.addDeal(client.id, f.fixed.id, { departmentId: f.other.id });
    const token = f.scoped.token;
    await f.grant(f.scoped.id, p.view, 'ASSIGNED');
    await f.api(token).get(deals + '/' + local.id).expect(200);
    await f.api(token).get(deals + '/' + outside.id).expect(404);
    await f.grant(f.scoped.id, p.view, 'OWN');
    await f.api(token).get(deals + '/' + local.id).expect(404);
    await f.grant(f.scoped.id, p.view, 'DEPARTMENT');
    await f.api(token).get(deals + '/' + local.id).expect(200);
    await f.api(token).get(deals + '/' + outside.id).expect(404);
    await f.api(token).patch(deals + '/' + local.id + '/pricing').send({ baseAmount: '1' }).expect(403);
    await f.grant(f.scoped.id, p.assign, 'DEPARTMENT');
    await f.api(token).patch(deals + '/' + local.id + '/assignment')
      .send({ departmentId: f.other.id, assignedToId: null }).expect(403);
    await f.api(token).patch(deals + '/' + local.id + '/assignment')
      .send({ departmentId: f.departmentId, assignedToId: f.manager.id }).expect(200);
    await f.grant(f.scoped.id, p.view, 'ALL', 'DENY');
    await f.api(token).get(deals).expect(403);
  });
});
