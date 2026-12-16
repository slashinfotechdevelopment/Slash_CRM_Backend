import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { commercialPermissions as p } from '../src/modules/commercial-documents/constants/document-permissions.constants';
import { quotationPermissions } from '../src/modules/quotations/constants/quotation-permissions.constants';
import { previewDay } from '../src/modules/settings/documents/services/document-numbering.service';
import { artifact, commercialFixture } from './commercial-document-fixture';
import { withSettingsBrowser } from './e2e/settings-browser-fixture';
import { item, quotes, rules } from './quotation-fixture';

type Page = import('puppeteer-core').Page;
type ElementHandle<T extends Node> = import('puppeteer-core').ElementHandle<T>;

async function button(page: Page, label: string, panel = 'body') {
  const handle = await page.waitForFunction((label, panel) => [...document.querySelectorAll<HTMLButtonElement>(panel + ' button')]
    .find(row => row.textContent?.trim() === label && !row.disabled), { timeout: 18000 }, label, panel);
  const element = handle.asElement() as ElementHandle<HTMLButtonElement> | null;
  if (!element) throw new Error('Missing accessible button ' + label);
  await element.click();
}
async function request(page: Page, suffix: string, method: string, run: () => Promise<void>) {
  const done = page.waitForResponse(res => res.request().method() === method && new URL(res.url()).pathname.endsWith(suffix), { timeout: 50000 });
  await run();
  const response = await done;
  expect(response.ok()).toBe(true);
  return response;
}
async function navigate(page: Page, origin: string, route: string, text: string) {
  await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(text => document.querySelector('h1')?.textContent === text, { timeout: 18000 }, text);
}
async function quoteAction(page: Page, buttonLabel: string, route: string) {
  await button(page, buttonLabel);
  return request(page, route, 'POST', () => page.click('[role="dialog"] button[type="submit"]'));
}
async function selectByLabel(page: Page, label: string, value: string) {
  const handle = await page.waitForFunction((label, value) => Array.from(document.querySelectorAll('label'))
    .find(row => row.firstChild?.textContent?.trim() === label)?.querySelector<HTMLSelectElement>('select')
    ?.querySelector('option[value="' + CSS.escape(value) + '"]'), { timeout: 18000 }, label, value);
  await handle.dispose();
  await page.evaluate((label, value) => {
    const select = Array.from(document.querySelectorAll('label')).find(row => row.firstChild?.textContent?.trim() === label)
      ?.querySelector<HTMLSelectElement>('select');
    if (!select) throw new Error('Missing labeled select');
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }, label, value);
}
async function responsive(page: Page, prefix: string) {
  for (const width of [1366, 768, 390]) {
    await page.setViewport({ width, height: 880, deviceScaleFactor: 1 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    if (process.env.SLASH_E2E_RUN_ROOT) await page.screenshot({ fullPage: true,
      path: join(process.env.SLASH_E2E_RUN_ROOT, prefix + '-' + width + '.png') as `${string}.png` });
  }
}
async function external(staff: Page, origin: string, link: string, run: (customer: Page) => Promise<void>) {
  const ctx = await staff.browser().createBrowserContext();
  try {
    const page = await ctx.newPage();
    let outside = 0, authorized = 0, unrelated = 0;
    await page.setRequestInterception(true);
    page.on('request', req => {
      const url = new URL(req.url());
      if (url.pathname.startsWith('/api/') && req.headers().authorization) authorized++;
      if (url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/public/documents/')) unrelated++;
      if (url.origin !== origin && !['blob:', 'data:'].includes(url.protocol)) { outside++; void req.abort(); }
      else void req.continue();
    });
    const initial = page.waitForResponse(response =>
      new URL(response.url()).pathname === '/api/public/documents/view' && response.request().method() === 'POST',
    { timeout: 18000 });
    await page.goto(link, { waitUntil: 'domcontentloaded' }).catch(() => { throw new Error('The isolated customer page failed to open.'); });
    expect((await initial).status()).toBe(200);
    await page.waitForSelector('h1', { timeout: 18000 });
    expect(await page.evaluate(() => !location.hash && localStorage.getItem('slash_crm_access_token') === null)).toBe(true);
    expect(await page.evaluate(() => document.querySelectorAll('nav').length)).toBe(0);
    await run(page);
    expect([outside, authorized, unrelated]).toEqual([0, 0, 0]);
  } finally { await ctx.close(); }
}
async function share(page: Page, documentId: string, accept: boolean) {
  await button(page, 'Manage sharing');
  if (accept) {
    const checkbox = await page.waitForFunction(() => Array.from(document.querySelectorAll('label')).find(label =>
      label.textContent?.trim() === 'accept')?.querySelector('input'));
    await (checkbox.asElement() as ElementHandle<HTMLInputElement> | null)?.click();
  }
  const result = await request(page, '/commercial-documents/' + documentId + '/links', 'POST', () => button(page, 'Create secure link'));
  return (await result.json()).data.url as string;
}

describe('Phase 10.2 commercial browser workflows', () => {
  it('uses independent authenticated approvals and a public customer session through accepted quotation', async () => {
    const f = await commercialFixture();
    try {
      const prep = await f.prisma.user.findUniqueOrThrow({ where: { id: f.manager.id }, select: { userCode: true } });
      const approver = await f.prisma.user.findUniqueOrThrow({ where: { id: f.scoped.id }, select: { userCode: true } });
      const role = await f.prisma.role.create({ data: { code: 'COMM-WEB-' + randomUUID().slice(0,8), name: 'Independent web approval' } });
      await f.prisma.userRole.create({ data: { userId: f.scoped.id, roleId: role.id } });
      for (const code of [quotationPermissions.view, quotationPermissions.decide, p.responses]) await f.grant(f.scoped.id, code, 'DEPARTMENT');
      const priority = (await f.prisma.quotationApprovalRule.aggregate({ _max: { priority: true } }))._max.priority ?? 0;
      await f.api().post(rules).send({ version: 0, name: 'Web approval', active: true, priority: priority + 1, amount: '100',
        currency: 'INR', matchMode: 'AND', businessTypes: ['CUSTOM'], departmentIds: [f.departmentId], roleIds: [role.id] }).expect(201);
      const subject = 'Isolated customer quotation ' + randomUUID().slice(0,8);
      const offered = await f.createQuote({ subject, items: [item('webbase', { description: 'Website build', rate: '250' }),
        item('webopt', { description: 'Analytics handover', rate: '40', optional: true, selected: false })] });
      const route = '/quotations/' + offered.id;
      await withSettingsBrowser('102', async ({ page: raw, origin }) => {
        const page = raw as Page;
        process.env.SLASH_PUBLIC_DOCUMENT_ORIGIN = origin;
        await navigate(page, origin, route, subject);
        const preview = await request(page, route + '/revisions/1/document/preview', 'POST', () => button(page, 'Preview draft PDF'));
        expect(preview.headers()['content-type']).toContain('application/pdf');
        await button(page, 'Close preview');
        await quoteAction(page, 'Submit for approval', route + '/actions/submit');
        await withSettingsBrowser('102', async ({ page: review, origin }) => {
          await navigate(review, origin, route, subject);
          await quoteAction(review, 'Approve quotation', route + '/actions/approve');
        }, approver.userCode);
        await navigate(page, origin, route, subject);
        const issued = (await (await quoteAction(page, 'Issue quotation', route + '/actions/issue')).json()).data;
        expect(issued.document.state).toBe('READY');
        const link = await share(page, issued.document.id, true);
        await external(page, origin, link, async customer => {
          await responsive(customer, 'quotation-public');
          const pdf = await request(customer, '/api/public/documents/pdf', 'POST', () => button(customer, 'Download PDF'));
          await artifact('phase102-quotation-browser.pdf', await pdf.buffer());
          const option = await customer.waitForFunction(() => [...document.querySelectorAll('label')]
            .find(label => label.textContent?.trim() === 'Analytics handover')?.querySelector('input'));
          await (option.asElement() as ElementHandle<HTMLInputElement> | null)?.click();
          await request(customer, '/api/public/documents/selection', 'POST', () => button(customer, 'Review final configuration'));
          await customer.type('input[name="name"]', 'Browser Customer');
          for (const name of ['termsAgree','amountAgree','paymentAgree']) await customer.click('input[name="' + name + '"]');
          const waiting = (await (await request(customer, '/api/public/documents/accept', 'POST',
            () => button(customer, 'Request approval'))).json()).data;
          expect(waiting.status).toBe('PENDING_APPROVAL');
          const pending = await f.prisma.quotationSelectionRequest.findFirstOrThrow({ where: { revision: { quotationId: offered.id } } });
          await f.api(f.scoped.token).post(quotes + '/' + offered.id + '/customer-responses/' + pending.id + '/decision')
            .send({ decision: 'APPROVED' }).expect(201);
          await request(customer, '/api/public/documents/selection', 'POST', () => button(customer, 'Refresh selection and approval status'));
          const result = (await (await request(customer, '/api/public/documents/accept', 'POST',
            () => button(customer, 'Confirm and accept quotation'))).json()).data;
          expect(result.status).toBe('ACCEPTED');
          await customer.waitForFunction(() => document.body.textContent?.includes('Quotation accepted.'));
        });
      }, prep.userCode);
      const proof = await f.prisma.quotationAcceptance.findUniqueOrThrow({ where: { quotationId: offered.id } });
      expect(proof.acceptedSnapshot).toMatchObject({ configuration: { selectedOptionalKeys: ['webopt'], totals: { grandTotal: '290.00' } } });
    } finally { await f.app.close(); }
  }, 165000);

  it('edits, issues and shares a Proposal from the web and opens it without CRM navigation', async () => {
    const f = await commercialFixture();
    try {
      const staff = await f.prisma.user.findUniqueOrThrow({ where: { id: f.manager.id }, select: { userCode: true } });
      const subject = 'Isolated browser proposal ' + randomUUID().slice(0,8);
      await withSettingsBrowser('102', async ({ page, origin }) => {
        process.env.SLASH_PUBLIC_DOCUMENT_ORIGIN = origin;
        await page.goto(origin + '/proposals/new?clientId=' + f.quoteClient.id, { waitUntil: 'domcontentloaded' });
        await selectByLabel(page, 'Document template', 'proposal-modern');
        await page.waitForSelector('input[maxlength="180"]');
        await page.type('input[maxlength="180"]', subject);
        const date = new Date(previewDay(undefined) + 'T00:00:00Z');
        date.setUTCDate(date.getUTCDate() + 30);
        await page.$eval('input[type="date"]:last-of-type', (el: HTMLInputElement) => el.focus());
        await page.evaluate((day: string) => {
          const inputs = document.querySelectorAll<HTMLInputElement>('input[type="date"]');
          const target = inputs[1];
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(target, day);
          target.dispatchEvent(new Event('input', { bubbles: true }));
          target.dispatchEvent(new Event('change', { bubbles: true }));
        }, date.toISOString().slice(0, 10));
        await page.type('textarea[aria-label="Paragraph 1"]', 'Discovery, delivery milestones and verification.');
        await responsive(page, 'proposal-editor');
        const saved = (await (await request(page, '/api/proposals', 'POST', () => button(page, 'Save draft'))).json()).data;
        const route = '/proposals/' + saved.id;
        await page.waitForFunction((subject: string) => document.querySelector('h1')?.textContent === subject, { timeout: 18000 }, subject);
        await responsive(page, 'proposal-staff');
        const issued = (await (await request(page, route + '/actions/issue', 'POST', () => button(page, 'Issue proposal'))).json()).data;
        expect(issued.doc.state).toBe('READY');
        const link = await share(page, issued.doc.id, false);
        await external(page, origin, link, async customer => {
          expect(await customer.$eval('h1', row => row.textContent)).toBe(subject);
          await responsive(customer, 'proposal-public');
          const pdf = await request(customer, '/api/public/documents/pdf', 'POST', () => button(customer, 'Download PDF'));
          await artifact('phase102-proposal-browser.pdf', await pdf.buffer());
          expect(await customer.evaluate(() => document.body.textContent?.includes('Discovery, delivery milestones'))).toBe(true);
        });
      }, staff.userCode);
    } finally { await f.app.close(); }
  }, 140000);

  it('previews, publishes and activates a structured template in Settings at three widths', async () => {
    const f = await commercialFixture();
    try {
      const staff = await f.prisma.user.findUniqueOrThrow({ where: { id: f.manager.id }, select: { userCode: true } });
      const name = 'Isolated template ' + randomUUID().slice(0,8);
      await withSettingsBrowser('102', async ({ page, origin }) => {
        await navigate(page, origin, '/settings/document-templates', 'Document Templates');
        await button(page, 'Create template');
        await page.waitForSelector('input[maxlength="120"]');
        await page.type('input[maxlength="120"]', name);
        await selectByLabel(page, 'Layout style', 'CLASSIC');
        await responsive(page, 'template-designer');
        const preview = await request(page, '/api/document-templates/preview', 'POST', () => button(page, 'Preview PDF'));
        expect(preview.headers()['content-type']).toContain('application/pdf');
        await button(page, 'Close preview');
        const created = await request(page, '/api/document-templates', 'POST', () => button(page, 'Create draft'));
        const id = (await created.json()).data.id;
        const row = await page.waitForFunction((name: string) => [...document.querySelectorAll('li')].find(li => li.textContent?.includes(name))
          ?.querySelector('button'), { timeout: 18000 }, name);
        await (row.asElement() as ElementHandle<HTMLElement> | null)?.click();
        await request(page, '/api/document-templates/' + id + '/publish', 'POST', () => button(page, 'Publish version'));
        await request(page, '/api/document-templates/' + id + '/activate', 'POST', () => button(page, 'Activate'));
        expect(await f.prisma.documentTemplate.findUniqueOrThrow({ where: { id }, include: { versions: true } }))
          .toMatchObject({ active: true, versions: [{ version: 1, configuration: { style: 'CLASSIC' } }] });
      }, staff.userCode);
    } finally { await f.app.close(); }
  }, 95000);
});
