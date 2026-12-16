import { randomUUID } from 'node:crypto';
import { billing, billingFixture, docs } from './phase12-fixture';
import { tokenOf } from './commercial-document-fixture';
import { work } from './execution-fixture';
import { occurrenceDates, isoDay } from '../src/modules/billing/utils/billing-recurrence.util';

describe('Phase 12 billing integrity', () => {
  let f: Awaited<ReturnType<typeof billingFixture>>;
  beforeAll(async () => { f = await billingFixture(); }, 65000);
  afterAll(async () => { await f?.app.close(); });

  it('preserves month-end anchors through shorter months and leap years', () => {
    expect(occurrenceDates(new Date('2028-01-31'), new Date('2028-04-30'), 'MONTH', 1).map(isoDay))
      .toEqual(['2028-01-31', '2028-02-29', '2028-03-31', '2028-04-30']);
  });

  it('deduplicates Project and Quotation claims, serializes reserve and issue, and serves private PDF bytes', async () => {
    const { acceptance } = await f.accepted();
    const project = await f.project(acceptance.id);
    const [source, viaProject] = await Promise.all([
      f.register('QUOTATION', acceptance.id), f.register('PROJECT', project.id),
    ]);
    expect([source.status, viaProject.status]).toEqual([201, 201]);
    expect(source.body.data.id).toBe(viaProject.body.data.id);
    const line = source.body.data.lines[0];
    const attempts = await Promise.all([1, 2].map(() => f.api().post(docs.slice(0, -1)).send(f.input(line.id, '118.00'))));
    expect(attempts.map(row => row.status).sort()).toEqual([201, 409]);
    const draft = attempts.find(row => row.status === 201)!.body.data;
    expect(draft.number).toBeNull();
    expect(draft.financial).toMatchObject({ net: '100.00', tax: '18.00', total: '118.00' });
    const submitted = (await f.action(draft.id, 'submit', draft.version).expect(200)).body.data;
    await f.action(draft.id, 'approve', submitted.version).expect(403);
    const approved = (await f.action(draft.id, 'approve', submitted.version, f.scoped.token).expect(200)).body.data;
    const issued = await Promise.all([1, 2].map(() => f.action(draft.id, 'issue', approved.version)));
    expect(issued.map(row => row.status)).toEqual([200, 200]);
    expect(new Set(issued.map(row => row.body.data.number)).size).toBe(1);
    expect(await f.prisma.organizationDocumentNumber.count({ where: { issuanceKey: 'billing-' + draft.id } })).toBe(1);
    await expect(f.prisma.billingInvoice.update({ where: { id: draft.id }, data: { financial: { total: '1.00' } } })).rejects.toThrow();
    const render = await f.api().post(docs + draft.id + '/render').expect(200);
    expect(render.body.data.state).toBe('READY');
    const file = await f.api().get(docs + draft.id + '/pdf').expect(200);
    expect(Buffer.from(file.body).subarray(0, 5).toString()).toBe('%PDF-');
    const link = (await f.api().post(docs + draft.id + '/shares').send({ channel: 'LINK', days: 1 }).expect(201)).body.data;
    const token = tokenOf(link.url);
    await f.open.post('/api/public/documents/billing/pdf').send({ token }).expect(200);
    await f.api().delete(docs + draft.id + '/shares/' + link.id).expect(200);
    await f.open.post('/api/public/documents/billing/pdf').send({ token }).expect(404);
    await f.grant(f.scoped.id, 'billing.view', 'DEPARTMENT', 'DENY');
    await f.api(f.scoped.token).get(docs + draft.id).expect(403);
    await f.grant(f.scoped.id, 'billing.view');
    const issuedRow = issued[0].body.data;
    const credit = (await f.api().post(docs + draft.id + '/credits').send({ key: randomUUID(),
      mode: 'CORRECTION_REBILL', reasonCode: 'EXCESS_VALUE_OR_TAX', reason: 'Correction to billed scope',
      supplyOn: f.today, gstEvidence: 'Isolated verified credit eligibility',
      lines: [{ claimId: draft.claims[0].id, total: '59.00' }], }).expect(201)).body.data;
    const pre = await f.approve(credit);
    await f.action(credit.id, 'issue', pre.version).expect(200);
    const balance = await f.prisma.billingAgreementLine.findUniqueOrThrow({ where: { id: line.id } });
    expect(balance.billed.toFixed(2)).toBe('59.00');
    expect((await f.prisma.billingInvoice.findUniqueOrThrow({ where: { id: draft.id } })).number).toBe(issuedRow.number);
    const replacement = (await f.api().post(docs.slice(0, -1)).send(f.input(line.id, '59.00')).expect(201)).body.data;
    expect(replacement.financial).toMatchObject({ net: '50.00', tax: '9.00', total: '59.00' });
  }, 100000);

  it('generates each due occurrence once and separates advance requests from statutory reservations', async () => {
    const { acceptance } = await f.accepted();
    const row = (await f.register('QUOTATION', acceptance.id).expect(201)).body.data;
    const line = row.lines[0].id;
    const advance = f.input(line, '20', { kind: 'ADVANCE_REQUEST', method: 'ADVANCE' });
    const first = (await f.api().post(docs.slice(0, -1)).send(advance).expect(201)).body.data;
    expect((await f.prisma.billingAgreementLine.findUniqueOrThrow({ where: { id: line } })).reserved.toFixed(2)).toBe('0.00');
    await f.api().post(docs.slice(0, -1)).send({ ...advance, key: randomUUID() }).expect(409);
    const final = await f.approve(first);
    await f.action(first.id, 'issue', final.version).expect(200);
    const schedule = (await f.api().post(billing + 'schedules').send({ agreementId: row.id, method: 'RECURRING', kind: 'INVOICE',
      place: '29', addressId: f.address.id, start: f.today, frequency: 'MONTH', allocations: [{ lineId: line, total: '118.00' }] }).expect(201)).body.data;
    const gen = billing + 'schedules/' + schedule.id + '/generate';
    const results = await Promise.all([1, 2].map(() => f.api().post(gen).send({})));
    expect(results.every(row => row.status === 201)).toBe(true);
    const generated = await f.prisma.billingOccurrence.findFirstOrThrow({ where: { scheduleId: schedule.id }, include: { invoice: true } });
    expect(generated).toMatchObject({ attempts: 1, invoice: { status: 'DRAFT', number: null } });
  }, 95000);

  it('independently approves customer-billable seconds and rejects a duplicated allocation', async () => {
    const { acceptance } = await f.accepted(true);
    const project = await f.project(acceptance.id);
    const agreement = (await f.register('QUOTATION', acceptance.id).expect(201)).body.data;
    const task = await f.task({ workType: 'DEVELOPMENT', projectId: project.id, estimatedHours: 4 });
    const log = (await f.api().post(work).send({ taskId: task.id, description: 'Implementation fixture',
      startedAt: new Date(Date.now() - 7200000).toISOString(), endedAt: new Date(Date.now() - 3600000).toISOString() }).expect(201)).body.data;
    const submitted = (await f.api().post(work + '/' + log.id + '/submit').send({ version: log.version }).expect(201)).body.data;
    await f.api(f.scoped.token).post(work + '/' + log.id + '/review').send({ status: 'APPROVED', version: submitted.version }).expect(201);
    const classification = { classification: 'BILLABLE', lineId: agreement.lines[0].id, seconds: 3600, description: 'Implementation hours' };
    await f.api().post(billing + 'work/' + log.id).send(classification).expect(403);
    const approval = (await f.api(f.scoped.token).post(billing + 'work/' + log.id).send(classification).expect(201)).body.data;
    const input = { key: randomUUID(), clientId: f.quoteClient.id, addressId: f.address.id,
      place: '29', uses: [{ approvalId: approval.id, seconds: 1800 }] };
    const one = (await f.api().post(billing + 'hourly').send(input).expect(201)).body.data;
    expect(one.financial).toMatchObject({ net: '50.00', tax: '9.00', total: '59.00' });
    await f.api().post(billing + 'hourly').send({ ...input, key: randomUUID(), uses: [{ approvalId: approval.id, seconds: 1801 }] }).expect(409);
  }, 95000);
});
