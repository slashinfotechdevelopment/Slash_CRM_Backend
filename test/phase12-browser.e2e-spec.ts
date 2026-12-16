import { randomUUID } from 'node:crypto';
import type { Page } from 'puppeteer-core';
import { withSettingsBrowser } from './e2e/settings-browser-fixture';
import { click, field, operation, responsive, select, show, visit } from './execution-browser-helpers';
import { item } from './quotation-fixture';
import { work } from './execution-fixture';
import { billing, billingFixture, docs } from './phase12-fixture';

async function dateInput(page: Page, name: string, value: string) {
  const selector = 'input[name="' + name + '"]';
  await page.waitForSelector(selector, { visible: true });
  await page.$eval(selector, (el, value) => {
    (el as HTMLInputElement).value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

async function data(res: Awaited<ReturnType<typeof operation>>) {
  return (await res.json()).data;
}

describe('Phase 12 Finance browser workflows', () => {
  let f: Awaited<ReturnType<typeof billingFixture>>;
  let editor: string, reviewer: string;
  beforeAll(async () => {
    f = await billingFixture();
    [editor, reviewer] = await Promise.all([f.manager.id, f.scoped.id].map(async id =>
      (await f.prisma.user.findUniqueOrThrow({ where: { id }, select: { userCode: true } })).userCode));
  }, 65000);
  afterAll(async () => { await f?.app.close(); });

  it('registers an accepted Development Quotation, schedules a draft, approves, issues and shares the PDF', async () => {
    const { acceptance } = await f.accepted();
    let id = '';
    await withSettingsBrowser('12', async ({ page: browser, origin }) => {
      const page = browser as Page;
      await visit(page, origin, '/finance/agreements', 'Billable Agreements');
      await responsive(page, 'finance-agreements');
      await click(page, 'Register source');
      await select(page, 'Commercial record', acceptance.id);
      await operation(page, billing + 'agreements', 'POST', () => click(page, 'Register agreement'));
      await show(page, 'Remaining billable');
      await click(page, 'Create schedule', 'a');
      await show(page, 'Schedule configuration');
      await field(page, 'Place of supply state code', '29');
      await dateInput(page, 'start', f.today);
      const amount = await page.waitForSelector('input[placeholder="INR per occurrence"]', { visible: true });
      await amount!.type('118.00');
      const schedule = await data(await operation(page, billing + 'schedules', 'POST', () => click(page, 'Save schedule')));
      await responsive(page, 'finance-schedules');
      const draft = await data(await operation(page, billing + 'schedules/' + schedule.id + '/generate', 'POST', () => click(page, 'Generate due draft')));
      id = draft.id;
      await visit(page, origin, '/finance/documents/' + id, 'Tax Invoice');
      await show(page, 'Approval history');
      await click(page, 'Submit');
      await operation(page, docs + id + '/actions/submit', 'POST', () => click(page, 'Confirm submit'));
    }, editor);
    await withSettingsBrowser('12', async ({ page: browser, origin }) => {
      const page = browser as Page;
      await visit(page, origin, '/finance/documents/' + id, 'Tax Invoice');
      await click(page, 'Approve');
      await operation(page, docs + id + '/actions/approve', 'POST', () => click(page, 'Confirm approve'));
    }, reviewer);
    await withSettingsBrowser('12', async ({ page: browser, origin }) => {
      const page = browser as Page;
      await visit(page, origin, '/finance/documents/' + id, 'Tax Invoice');
      await click(page, 'Issue');
      await dateInput(page, 'serviceSupplyOn', f.today);
      await field(page, 'GST issuance eligibility evidence', 'Isolated ordinary service timing');
      const issued = await data(await operation(page, docs + id + '/actions/issue', 'POST', () => click(page, 'Confirm issue')));
      expect(issued.number).toMatch(/^B12\//);
      await responsive(page, 'finance-invoice');
      await operation(page, docs + id + '/render', 'POST', () => click(page, 'Render PDF'));
      await show(page, 'PDF ready');
      process.env.SLASH_PUBLIC_DOCUMENT_ORIGIN = origin;
      const share = await data(await operation(page, docs + id + '/shares', 'POST', () => click(page, 'Prepare share')));
      await visit(page, origin, new URL(share.url).pathname + new URL(share.url).hash, 'Billing document');
      const file = await operation(page, '/api/public/documents/billing/pdf', 'POST', () => click(page, 'Download PDF'));
      expect(file.headers()['content-type']).toMatch(/application\/pdf/);
    }, editor);
  }, 210000);

  it('creates a partial Credit Note and preserves the original billed agreement identity', async () => {
    const { acceptance } = await f.accepted();
    const agreement = (await f.register('QUOTATION', acceptance.id).expect(201)).body.data;
    const draft = (await f.api().post(docs.slice(0, -1)).send(f.input(agreement.lines[0].id, '118.00')).expect(201)).body.data;
    const approved = await f.approve(draft);
    await f.action(draft.id, 'issue', approved.version).expect(200);
    let noteId = '';
    await withSettingsBrowser('12', async ({ page: browser, origin }) => {
      const page = browser as Page;
      await visit(page, origin, '/finance/documents/' + draft.id, 'B12');
      await click(page, 'Create Credit Note');
      await dateInput(page, 'supplyOn', f.today);
      await field(page, 'GST eligibility evidence reference', 'Verified isolated correction ' + randomUUID());
      await field(page, 'Reason shown on Credit Note', 'Reduced service scope');
      const fieldInput = await page.waitForSelector('input[placeholder="Amount to credit"]', { visible: true });
      await fieldInput!.type('59.00');
      noteId = (await data(await operation(page, docs + draft.id + '/credits', 'POST', () => click(page, 'Save Credit Note draft')))).id;
      await show(page, 'Credit Note');
    }, editor);
    const record = await f.prisma.billingInvoice.findUniqueOrThrow({ where: { id: noteId } });
    const before = await f.approve(record);
    await f.action(noteId, 'issue', before.version).expect(200);
    const line = await f.prisma.billingAgreementLine.findUniqueOrThrow({ where: { id: agreement.lines[0].id } });
    expect(line.billed.toFixed(2)).toBe('59.00');
    expect(line.reduction.toFixed(2)).toBe('59.00');
  }, 100000);

  it('consolidates a Course and a fee-based Internship and excludes FREE and stipend enrollments', async () => {
    const offer = (key: string, offeringId: string, planId: string, desc: string) => item(key, {
      source: 'CATALOG', offeringId, planId, description: desc, sacHsn: '999293', taxMode: 'EXCLUSIVE', taxCodeId: f.tax.id,
    });
    const { acceptance } = await f.acceptQuote({ items: [
      offer('course', f.course.id, f.coursePlan.id, 'Billing course service'),
      offer('internship', f.internship.id, f.fee.id, 'Billing internship service'),
    ] });
    const course = await f.createBatch(), internship = await f.createBatch({ kind: 'INTERNSHIP', offeringId: f.internship.id, planId: f.fee.id });
    const enroll = (batchId: string, lineKey: string) => f.enrollParticipant(batchId, {
      source: { type: 'ACCEPTED_QUOTATION', acceptanceId: acceptance.id, lineKey },
    });
    const [a, b] = await Promise.all([enroll(course.id, 'course'), enroll(internship.id, 'internship')]);
    const [first, second] = await Promise.all([f.register('ENROLLMENT', a.id), f.register('ENROLLMENT', b.id)]);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(first.body.data.id).toBe(second.body.data.id);
    const summary = (await f.api().get(billing + 'related/ENROLLMENT/' + a.id).expect(200)).body.data;
    expect(summary.agreements).toHaveLength(1);
    expect(summary.agreements[0].id).toBe(first.body.data.id);
    for (const planId of [f.free.id, f.stipend.id]) {
      const batch = await f.createBatch({ kind: 'INTERNSHIP', offeringId: f.internship.id, planId });
      const deal = await f.confirmed(f.internship.id, planId);
      const row = await f.enrollParticipant(batch.id, { source: { type: 'DEAL', dealId: deal.id } });
      await f.register('ENROLLMENT', row.id).expect(409);
    }
    const agreement = first.body.data;
    await withSettingsBrowser('12', async ({ page: browser, origin }) => {
      const page = browser as Page;
      await visit(page, origin, '/finance/documents/new?agreement=' + agreement.id, 'Create billing draft');
      await field(page, 'Place of supply state code', '29');
      for (const line of agreement.lines) {
        const selector = 'input[aria-label="Bill ' + line.snapshot.description + '"]';
        const input = await page.waitForSelector(selector, { visible: true });
        await input!.type(line.total);
      }
      const invoice = await data(await operation(page, docs.slice(0, -1), 'POST', () => click(page, 'Save draft')));
      expect(invoice.claims).toHaveLength(2);
      await show(page, 'Approval history');
      await responsive(page, 'finance-consolidated-invoice');
      await visit(page, origin, '/finance/reports', 'Billing Reports');
      await select(page, 'Operational allocation type', 'ENROLLMENT');
      await select(page, 'Enrollment', a.id);
      await show(page, 'Allocated value');
      await responsive(page, 'finance-enrollment-report');
    }, editor);
  }, 120000);

  it('classifies an approved Work Log in the web UI and rejects duplicate billing quantities', async () => {
    const { acceptance } = await f.accepted(true);
    const project = await f.project(acceptance.id);
    const agreement = (await f.register('QUOTATION', acceptance.id).expect(201)).body.data;
    const task = await f.task({ workType: 'DEVELOPMENT', projectId: project.id, estimatedHours: 4 });
    const log = (await f.api().post(work).send({ taskId: task.id, description: 'Phase 12 hourly browser evidence',
      startedAt: new Date(Date.now() - 7200000).toISOString(), endedAt: new Date(Date.now() - 3600000).toISOString() }).expect(201)).body.data;
    const submitted = (await f.api().post(work + '/' + log.id + '/submit').send({ version: log.version }).expect(201)).body.data;
    await f.api(f.scoped.token).post(work + '/' + log.id + '/review').send({ status: 'APPROVED', version: submitted.version }).expect(201);
    let approvalId = '';
    await withSettingsBrowser('12', async ({ page: browser, origin }) => {
      const page = browser as Page;
      await visit(page, origin, '/execution/work-logs', 'Work Logs');
      await show(page, 'Phase 12 hourly browser evidence');
      await click(page, 'Customer billing');
      await select(page, 'Billing agreement', agreement.id);
      await select(page, 'Hourly agreement line', agreement.lines[0].id);
      await field(page, 'Customer billing description', 'Implementation hours');
      const approval = await data(await operation(page, billing + 'work/' + log.id, 'POST',
        () => click(page, 'Record billing classification')));
      approvalId = approval.id;
    }, reviewer);
    await withSettingsBrowser('12', async ({ page: browser, origin }) => {
      const page = browser as Page;
      await visit(page, origin, '/finance/work', 'Approved Billable Work');
      await select(page, 'Client', f.quoteClient.id);
      await field(page, 'Place of supply state code', '29');
      const input = await page.waitForSelector('input[name="' + approvalId + '"]', { visible: true });
      await input!.type('1800');
      const draft = await data(await operation(page, billing + 'hourly', 'POST', () => click(page, 'Create hourly draft')));
      expect(draft.financial).toMatchObject({ net: '50.00', tax: '9.00', total: '59.00' });
      await show(page, 'Approval history');
      await responsive(page, 'finance-hourly');
    }, editor);
    await f.api().post(billing + 'hourly').send({ key: randomUUID(), clientId: f.quoteClient.id,
      addressId: f.address.id, place: '29', uses: [{ approvalId, seconds: 1801 }] }).expect(409);
  }, 120000);
});
