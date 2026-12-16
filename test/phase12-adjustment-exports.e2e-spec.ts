import { randomUUID } from 'node:crypto';
import { billing, billingFixture, docs } from './phase12-fixture';
import { changes, projects, work } from './execution-fixture';
import { consent, publicDocs, tokenOf } from './commercial-document-fixture';
import { item } from './quotation-fixture';

describe('Phase 12 statutory controls, exports and adjustments', () => {
  let f: Awaited<ReturnType<typeof billingFixture>>;
  beforeAll(async () => { f = await billingFixture(); }, 65000);
  afterAll(async () => { await f?.app.close(); });

  it('freezes independent review, invalidates a revised draft, and rejects late or undocumented issuance', async () => {
    const { acceptance } = await f.accepted();
    const agreement = (await f.register('QUOTATION', acceptance.id).expect(201)).body.data;
    const line = agreement.lines[0].id;
    const draft = (await f.api().post(docs.slice(0, -1)).send(f.input(line, '118.00')).expect(201)).body.data;
    const approved = await f.approve(draft);
    await f.api().post(docs + draft.id + '/actions/issue').send({ version: approved.version }).expect(400);
    await f.api().post(docs + draft.id + '/actions/issue').send({ version: approved.version, issuance: {
      supplyOn: '2020-01-01', evidence: 'Late issuance must fail', } }).expect(409);
    await f.grant(f.scoped.id, 'billing.approve', 'ALL', 'DENY');
    await f.action(draft.id, 'issue', approved.version).expect(409);
    await f.grant(f.scoped.id, 'billing.approve');
    const replacement = (await f.api().post(docs + draft.id + '/revisions').send({ version: approved.version,
      reason: 'Approved scope correction', draft: f.input(line, '117.30') }).expect(201)).body.data;
    expect(replacement.status).toBe('DRAFT');
    expect(await f.prisma.billingReview.count({ where: { invoiceId: replacement.id } })).toBe(0);
    expect(await f.prisma.billingReview.count({ where: { invoiceId: draft.id } })).toBe(1);
    expect(await f.prisma.billingInvoice.findUniqueOrThrow({ where: { id: draft.id } })).toMatchObject({
      status: 'WITHDRAWN', number: null, approvedHash: null,
    });
    const final = await f.approve(replacement);
    await f.action(replacement.id, 'issue', final.version).expect(200);
    const report = (await f.api().get(billing + 'reports/register').query({ clientId: f.quoteClient.id }).expect(200)).body.data;
    expect(report.items.find((row: { id: string }) => row.id === replacement.id)).toMatchObject({ total: '117.30' });
    expect(report.grouped.gst.map((row: { label: string }) => row.label).sort()).toEqual(['CGST', 'SGST']);
    await f.api().get(billing + 'reports/register.csv').query({ clientId: f.quoteClient.id }).expect(200).expect('Content-Type', /text\/csv/);
    await f.api().get(billing + 'reports/register.xlsx').query({ clientId: f.quoteClient.id }).expect(200).expect('Content-Type', /spreadsheetml/);
    await f.api().get(billing + 'reports/register.pdf').query({ clientId: f.quoteClient.id }).expect(200).expect('Content-Type', /application\/pdf/);
    await f.grant(f.manager.id, 'billing.export', 'ALL', 'DENY');
    await f.api().get(billing + 'reports/register.xlsx').expect(403);
    await f.grant(f.manager.id, 'billing.export');
  }, 75000);

  it('issues a Debit Note only against an accepted Change Order extending the original agreement', async () => {
    const { acceptance } = await f.accepted();
    const project = await f.project(acceptance.id);
    const agreement = (await f.register('QUOTATION', acceptance.id).expect(201)).body.data;
    const original = (await f.api().post(docs.slice(0, -1)).send(f.input(agreement.lines[0].id, '118.00')).expect(201)).body.data;
    const approved = await f.approve(original);
    await f.action(original.id, 'issue', approved.version).expect(200);
    const created = (await f.api().post(projects + '/' + project.id + '/change-orders').send({
      subject: 'Additional taxable service', scope: 'Verified billing scope', requirements: 'Acceptance requirement',
      validUntil: '2099-12-31', placeState: '29', items: [item('additional', {
        description: 'Approved support', sacHsn: '998314', rate: '40', taxCodeId: f.tax.id, taxMode: 'EXCLUSIVE',
      })],
    }).expect(201)).body.data;
    const route = changes + '/' + created.id;
    const issued = (await f.api().post(route + '/actions').send({ action: 'ISSUE', version: created.revision.version }).expect(201)).body.data;
    const rendered = (await f.api().post(route + '/revisions/' + issued.revision.id + '/render').expect(201)).body.data;
    const token = tokenOf((await f.link(rendered.id, ['view', 'accept'])).url);
    const selected = (await f.open.post(publicDocs + 'change-order/selection').send({ token }).expect(200)).body.data;
    await f.open.post(publicDocs + 'change-order/accept').send({ token, ...consent(selected.configurationHash) }).expect(200);
    const change = await f.prisma.changeOrderAcceptance.findUniqueOrThrow({ where: { orderId: created.id } });
    const additional = (await f.register('CHANGE_ORDER', change.id).expect(201)).body.data;
    const request = { key: randomUUID(), reason: 'Additional authorized scope', termsEvidence: 'Accepted Change Order',
      allocations: [{ lineId: additional.lines[0].id, total: '47.20' }] };
    const debit = (await f.api().post(docs + original.id + '/debits').send(request).expect(201)).body.data;
    expect(debit.financial).toMatchObject({ tax: '7.20', total: '47.20', net: '40.00' });
    const review = await f.approve(debit);
    const posted = (await f.action(debit.id, 'issue', review.version).expect(200)).body.data;
    expect(posted.number).toMatch(/^D12\//);
    expect((await f.prisma.billingAgreementLine.findUniqueOrThrow({ where: { id: additional.lines[0].id } })).billed.toFixed(2)).toBe('47.20');
    expect(await f.prisma.billingInvoice.findUniqueOrThrow({ where: { id: original.id } })).toMatchObject({ kind: 'INVOICE', status: 'ISSUED' });
  }, 90000);

  it('requires full correction credits before permitting changes to an issued Work Log', async () => {
    const { acceptance } = await f.accepted(true);
    const project = await f.project(acceptance.id);
    const agreement = (await f.register('QUOTATION', acceptance.id).expect(201)).body.data;
    const task = await f.task({ workType: 'DEVELOPMENT', projectId: project.id, estimatedHours: 4 });
    const log = (await f.api().post(work).send({ taskId: task.id, description: 'Billable correction fixture',
      startedAt: new Date(Date.now() - 14400000).toISOString(), endedAt: new Date(Date.now() - 10800000).toISOString() }).expect(201)).body.data;
    const sent = (await f.api().post(work + '/' + log.id + '/submit').send({ version: log.version }).expect(201)).body.data;
    const reviewed = (await f.api(f.scoped.token).post(work + '/' + log.id + '/review')
      .send({ status: 'APPROVED', version: sent.version }).expect(201)).body.data;
    const classified = (await f.api(f.scoped.token).post(billing + 'work/' + log.id).send({
      classification: 'BILLABLE', lineId: agreement.lines[0].id, seconds: 3600, description: 'Correction fixture',
    }).expect(201)).body.data;
    const draft = (await f.api().post(billing + 'hourly').send({ key: randomUUID(), clientId: f.quoteClient.id,
      addressId: f.address.id, place: '29', uses: [{ approvalId: classified.id, seconds: 1800 }] }).expect(201)).body.data;
    const correction = () => f.api(f.scoped.token).post(work + '/' + log.id + '/correct').send({
      version: reviewed.version, reason: 'Work evidence revisited',
      startedAt: new Date(Date.now() - 14400000).toISOString(), endedAt: new Date(Date.now() - 12600000).toISOString(),
    });
    await correction().expect(409);
    const approved = await f.approve(draft);
    await f.action(draft.id, 'issue', approved.version).expect(200);
    await correction().expect(409);
    const credit = (await f.api().post(docs + draft.id + '/credits').send({
      key: randomUUID(), mode: 'CORRECTION_REBILL', reasonCode: 'EXCESS_VALUE_OR_TAX', reason: 'Full hourly correction',
      supplyOn: f.today, gstEvidence: 'Isolated verified credit eligibility', lines: [{ claimId: draft.claims[0].id, total: '59.00' }],
    }).expect(201)).body.data;
    const approvedCredit = await f.approve(credit);
    await f.action(credit.id, 'issue', approvedCredit.version).expect(200);
    await correction().expect(201);
  }, 90000);
});
