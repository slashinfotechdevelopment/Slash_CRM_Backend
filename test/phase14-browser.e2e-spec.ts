import { strict as assert } from 'node:assert';
import { join } from 'node:path';
import puppeteer, { type Browser, type BrowserContext, type Page } from 'puppeteer-core';
import { click, field, operation, select, show } from './execution-browser-helpers';
import { serveBrowserBuild } from './e2e/phase88-browser-server';
import { publicSupport, support, supportFixture } from './phase14-fixture';

const { waitForMail, clearMail } = require('./e2e/mail.cjs') as {
  waitForMail: (email: string) => Promise<{ text: string }[]>; clearMail: () => void;
};
jest.setTimeout(150000);
let fixture: Awaited<ReturnType<typeof supportFixture>>;
let browser: Browser;
let web: Awaited<ReturnType<typeof serveBrowserBuild>>;
let staff: BrowserContext;
let customer: BrowserContext;
let staffPage: Page;
let guestPage: Page;
const errors: string[] = [];

async function preparePage(context: BrowserContext) {
  const page = await context.newPage();
  await page.setRequestInterception(true);
  page.on('request', req => {
    const url = new URL(req.url());
    if (url.hostname === 'fonts.googleapis.com' && req.resourceType() === 'stylesheet') {
      void req.respond({ status: 200, contentType: 'text/css', body: '' });
      return;
    }
    void (url.origin === web.origin || ['data:', 'blob:'].includes(url.protocol) ? req.continue() : req.abort());
  });
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('response', response => {
    const url = new URL(response.url());
    if (response.status() >= 500 || (response.status() >= 400 && url.pathname.startsWith('/api/')) ||
      (response.status() === 404 && !url.pathname.startsWith('/api/'))) {
      errors.push(String(response.status()) + ' ' + url.pathname);
    }
  });
  return page;
}

beforeAll(async () => {
  assert.ok(process.env.SLASH_PHASE88_WEB_BUILD, 'Provide the staged private frontend build.');
  fixture = await supportFixture();
  await fixture.app.listen(0, '127.0.0.1');
  web = await serveBrowserBuild(process.env.SLASH_PHASE88_WEB_BUILD, await fixture.app.getUrl());
  process.env.SLASH_PUBLIC_DOCUMENT_ORIGIN = web.origin;
  const email = fixture.manager.user.email;
  clearMail();
  await fixture.anonymous.post('/api/auth/send-otp').send({ email }).expect(200);
  const otp = (await waitForMail(email))[0]?.text.match(/\b[1-9]\d{5}\b/)?.[0];
  assert.ok(otp, 'The isolated outbox should contain the employee OTP.');
  const session = (await fixture.anonymous.post('/api/auth/verify-otp').send({ email, otp }).expect(200)).body.data;
  const profile = (await fixture.anonymous.get('/api/auth/me').set('Authorization', 'Bearer ' + session.accessToken)
    .expect(200)).body.data;
  expect(profile.permissions.map((entry: string | { code: string }) => typeof entry === 'string' ? entry : entry.code))
    .toEqual(expect.arrayContaining(['support_tickets.view', 'support_tickets.settings']));
  browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  staff = await browser.createBrowserContext();
  customer = await browser.createBrowserContext();
  staffPage = await preparePage(staff);
  guestPage = await preparePage(customer);
  await staffPage.evaluateOnNewDocument((origin: string, access: string, refresh: string, user: unknown) => {
    if (location.origin !== origin || localStorage.getItem('slash_crm_access_token')) return;
    localStorage.setItem('slash_crm_user', JSON.stringify(user));
    localStorage.setItem('slash_crm_access_token', access);
    localStorage.setItem('slash_crm_refresh_token', refresh);
  }, web.origin, session.accessToken, session.refreshToken, profile);
});

afterEach(() => {
  const failures = errors.splice(0);
  expect(failures).toEqual([]);
});

afterAll(async () => {
  await staff?.close();
  await customer?.close();
  await browser?.close();
  await web?.close();
  await fixture?.app.close();
  delete process.env.SLASH_PUBLIC_DOCUMENT_ORIGIN;
});

async function responsive(page: Page, tag: string) {
  for (const width of [1366, 768, 390]) {
    await page.setViewport({ width, height: 900, deviceScaleFactor: 1 });
    await page.evaluate(async () => {
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      await Promise.all(document.getAnimations().filter(animation =>
        animation.effect?.getTiming().iterations !== Infinity).map(animation => animation.finished.catch(() => undefined)));
      document.querySelector('main')?.scrollTo(0, 0);
      window.scrollTo(0, 0);
    });
    expect(await page.evaluate(() => {
      const main = document.querySelector('main');
      const aside = document.querySelector('aside');
      return document.documentElement.scrollWidth <= window.innerWidth + 1 &&
        (!main || main.scrollWidth <= main.clientWidth + 1) &&
        (!aside || window.innerWidth >= 1024 || aside.getBoundingClientRect().right <= 1);
    })).toBe(true);
    await page.screenshot({ path: join(process.env.SLASH_E2E_RUN_ROOT!, tag + '-' + width + '.png') as `${string}.png` });
  }
}

async function form(page: Page, subject: string, internal: boolean, publicForm = false) {
  if (!publicForm) {
    await select(page, 'Ticket type', internal ? 'INTERNAL_SUPPORT' : 'CUSTOMER_SUPPORT');
    if (!internal) await select(page, 'Client', fixture.client.id);
  }
  await field(page, publicForm ? 'Your name' : 'Requester name', 'Browser requester');
  await field(page, 'Subject', subject);
  await field(page, 'Description', 'This issue was submitted through the real browser form.');
  await select(page, 'Category', fixture.category.id);
  await select(page, 'Priority', fixture.priority.id);
}

async function visit(page: Page, origin: string, route: string, heading: string) {
  const response = await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
  expect(response?.status()).toBe(200);
  await page.waitForFunction(label =>
    [...document.querySelectorAll('h1')].some(node => node.textContent?.includes(label)),
  { timeout: 10000 }, heading);
  expect(new URL(page.url()).pathname).toBe(new URL(route, origin).pathname);
}

async function staffCreate(page: Page, subject: string, internal: boolean) {
  await visit(page, web.origin, '/support/tickets/new', 'Create support ticket');
  await form(page, subject, internal);
  const response = await operation(page, support + 'tickets', 'POST', () => click(page, 'Create ticket'));
  const { data } = await response.json();
  await show(page, data.number + ' · ' + subject);
  expect(new URL(page.url()).pathname).toBe('/support/tickets/' + data.id);
  return data as { id: string; number: string; version: number };
}

async function setStatus(page: Page, id: string, status: string, details?: string) {
  await select(page, 'Change status', status);
  if (details) await field(page, status === 'RESOLVED' ? 'Resolution details' : 'Reason', details);
  return operation(page, fixture.endpoint(id, '/status'), 'PATCH', () => click(page, 'Apply status'));
}

it('employee creates a customer ticket, assigns, replies, resolves and closes', async () => {
  await staffPage.setViewport({ width: 1366, height: 900 });
  const ticket = await staffCreate(staffPage, 'Browser customer ' + fixture.nonce, false);
  await select(staffPage, 'Department', fixture.departmentId);
  await select(staffPage, 'Assigned employee', fixture.manager.id);
  await field(staffPage, 'Assignment reason', 'Assign investigation to this employee.');
  await operation(staffPage, fixture.endpoint(ticket.id, '/assignment'), 'PATCH', () => click(staffPage, 'Save assignment'));
  await show(staffPage, 'Current status Assigned');
  await setStatus(staffPage, ticket.id, 'IN_PROGRESS');
  await show(staffPage, 'Current status In progress');
  await field(staffPage, 'Reply', 'I reviewed the submitted incident details.');
  await operation(staffPage, fixture.endpoint(ticket.id, '/replies'), 'POST', () => click(staffPage, 'Send reply'));
  await show(staffPage, 'I reviewed the submitted incident details.');
  await setStatus(staffPage, ticket.id, 'RESOLVED', 'Corrected the Client configuration and verified the result.');
  await show(staffPage, 'Current status Resolved');
  await setStatus(staffPage, ticket.id, 'CLOSED');
  await show(staffPage, 'Current status Closed');
  expect(await staffPage.evaluate(() => [...document.querySelectorAll('button')].some(button => button.textContent === 'Save assignment'))).toBe(false);
  expect(await fixture.prisma.supportTicket.findUnique({ where: { id: ticket.id }, select: { status: true, assigneeId: true } }))
    .toEqual({ status: 'CLOSED', assigneeId: fixture.manager.id });
  await responsive(staffPage, 'support-employee-customer');
});

it('employee creates an internal ticket, links a Task, adds a note and sees recorded work', async () => {
  await staffPage.setViewport({ width: 768, height: 900 });
  const ticket = await staffCreate(staffPage, 'Browser internal ' + fixture.nonce, true);
  const task = (await fixture.api().post('/api/tasks').send({ title: 'Browser linked Task', description: 'Record support activity' })
    .expect(201)).body.data;
  await field(staffPage, 'Existing Task ID', task.id);
  await operation(staffPage, fixture.endpoint(ticket.id, '/tasks/link'), 'POST', () => click(staffPage, 'Link Task'));
  await show(staffPage, 'Browser linked Task');
  await staffPage.evaluate(() => {
    const checkbox = Array.from(document.querySelectorAll('label')).find(item => item.textContent?.trim() === 'Private internal note')
      ?.querySelector<HTMLInputElement>('input');
    if (!checkbox) throw new Error('Missing private-note checkbox');
    checkbox.click();
  });
  await field(staffPage, 'Internal note', 'Internal evidence <b>rendered as text</b>.');
  await operation(staffPage, fixture.endpoint(ticket.id, '/notes'), 'POST', () => click(staffPage, 'Add private note'));
  await show(staffPage, 'Internal evidence <b>rendered as text</b>.');
  await fixture.api().post('/api/work-logs').send({ taskId: task.id, description: 'Browser fixture work',
    startedAt: new Date(Date.now() - 900_000).toISOString(), durationSeconds: 180 }).expect(201);
  await visit(staffPage, web.origin, '/support/tickets/' + ticket.id, ticket.number);
  await show(staffPage, '3 min · Draft');
  expect(await fixture.prisma.supportMessage.count({ where: { ticketId: ticket.id, visibility: 'PRIVATE' } })).toBe(1);
  await responsive(staffPage, 'support-employee-internal');
});

it('customer submits, tracks, replies, confirms and reopens on a narrow viewport', async () => {
  await guestPage.setViewport({ width: 390, height: 900 });
  const link = await fixture.submissionLink();
  await visit(guestPage, web.origin, new URL(link.url).pathname + new URL(link.url).hash, 'Submit a support request');
  await form(guestPage, 'Browser public ' + fixture.nonce, false, true);
  const response = await operation(guestPage, publicSupport + 'submission', 'POST', () => click(guestPage, 'Submit ticket'));
  const submitted = (await response.json()).data;
  const trackingLink = new URL(submitted.trackingUrl);
  expect([trackingLink.origin, trackingLink.pathname, trackingLink.hash.length]).toEqual([web.origin, '/support/track', 44]);
  const tracking = guestPage.waitForResponse(item => new URL(item.url()).pathname === publicSupport + 'tracking', { timeout: 16000 });
  await click(guestPage, 'Track ticket', 'a');
  const tracked = await tracking;
  expect(tracked.status()).toBe(200);
  expect((await tracked.json()).data.ticket.number).toBe(submitted.number);
  await show(guestPage, 'Support ticket ' + submitted.number);
  expect(new URL(guestPage.url()).pathname).toBe('/support/track');
  await field(guestPage, 'Reply', 'Thank you. I have added additional details.');
  await operation(guestPage, publicSupport + 'tracking/replies', 'POST', () => click(guestPage, 'Send reply'));
  const ticket = await fixture.prisma.supportTicket.findUniqueOrThrow({ where: { number: submitted.number } });
  const active = await fixture.change(ticket, 'IN_PROGRESS');
  await fixture.change(active, 'RESOLVED', 'Validated the configuration changes with the customer.');
  await guestPage.reload({ waitUntil: 'domcontentloaded' });
  await show(guestPage, 'Confirm resolution');
  await operation(guestPage, publicSupport + 'tracking/status', 'POST', () => click(guestPage, 'Confirm resolution'));
  await show(guestPage, 'Status Closed');
  await field(guestPage, 'Reopening reason', 'One account still shows the previous configuration.');
  await operation(guestPage, publicSupport + 'tracking/status', 'POST', () => click(guestPage, 'Reopen ticket'));
  await show(guestPage, 'Status Reopened');
  expect(await fixture.prisma.supportTicket.findUnique({ where: { id: ticket.id }, select: { status: true } }))
    .toEqual({ status: 'REOPENED' });
  await responsive(guestPage, 'support-customer-tracking');
});

it('employee updates Support Settings, views dashboard data and downloads the ticket report', async () => {
  await staffPage.setViewport({ width: 1366, height: 900 });
  await visit(staffPage, web.origin, '/support/settings', 'Support settings');
  const name = 'Browser settings ' + fixture.nonce;
  await click(staffPage, 'Document numbering', 'a');
  await show(staffPage, 'Numbering policy');
  expect(new URL(staffPage.url()).pathname).toBe('/settings/document-numbering');
  await staffPage.waitForSelector('select option[value="TICKET"]', { timeout: 10000 });
  await visit(staffPage, web.origin, '/support/settings', 'Support settings');
  await staffPage.waitForSelector('input[name="name"]');
  const inputs = await staffPage.$$('input[name="name"]');
  expect(inputs.length).toBe(3);
  await inputs[0].type(name);
  await operation(staffPage, support + 'settings/categories/new', 'PATCH', () => click(staffPage, 'Save category'));
  expect(await fixture.prisma.supportCategory.count({ where: { name } })).toBe(1);
  const dashboard = await operation(staffPage, support + 'dashboard', 'GET', () =>
    visit(staffPage, web.origin, '/support', 'Support overview'));
  expect((await dashboard.json()).data.total).toBeGreaterThan(0);
  await show(staffPage, 'Total tickets');
  await show(staffPage, 'Resolution cycles');
  await responsive(staffPage, 'support-overview');
  await visit(staffPage, web.origin, '/support/reports', 'Support reports');
  await show(staffPage, 'Browser customer ' + fixture.nonce);
  const csv = await operation(staffPage, support + 'reports/export', 'GET', () => click(staffPage, 'Export CSV'));
  expect(csv.headers()['content-type']).toContain('text/csv');
  await responsive(staffPage, 'support-register');
});
