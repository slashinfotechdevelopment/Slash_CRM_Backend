import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import { click, operation, show, visit } from './execution-browser-helpers';
import { serveBrowserBuild } from './e2e/phase88-browser-server';
import { createPhase83Fixture } from './phase83-fixture';

const { waitForMail, clearMail } = require('./e2e/mail.cjs') as {
  waitForMail: (email: string) => Promise<{ text: string }[]>; clearMail: () => void;
};
jest.setTimeout(150000);

let fixture: Awaited<ReturnType<typeof createPhase83Fixture>>;
let browser: Browser;
let page: Page;
let web: Awaited<ReturnType<typeof serveBrowserBuild>>;
const failures: string[] = [];
const consoleErrors: string[] = [];
let summaryFixture = false;

beforeAll(async () => {
  expect(process.env.DB_NAME).toMatch(/^slash_legacy_test_phase16_restore_[a-f0-9]{12}$/);
  fixture = await createPhase83Fixture();
  for (const code of ['insights.manage', 'insights.reports', 'insights.export', 'leads.view', 'quotations.view']) {
    await fixture.grant(fixture.manager.id, code);
  }
  const nonce = randomUUID().replaceAll('-', '').slice(0, 8);
  const phone = '91' + String(parseInt(nonce.slice(0, 7), 16)).padStart(8, '0');
  await fixture.prisma.lead.create({ data: {
    leadCode: 'P16-' + nonce, leadName: 'Browser verification lead', phone, normalizedPhone: phone,
    leadDate: new Date(), departmentId: fixture.valid.departmentId, createdById: fixture.manager.id,
  } });
  await fixture.app.listen(0, '127.0.0.1');
  web = await serveBrowserBuild(process.env.SLASH_PHASE88_WEB_BUILD!, await fixture.app.getUrl());
  const email = fixture.manager.user.email;
  clearMail();
  await fixture.api().post('/api/auth/send-otp').send({ email }).expect(200);
  const otp = (await waitForMail(email))[0]?.text.match(/\b[1-9]\d{5}\b/)?.[0];
  expect(otp).toBeDefined();
  const session = (await fixture.api().post('/api/auth/verify-otp').send({ email, otp }).expect(200)).body.data;
  const profile = (await fixture.api(session.accessToken).get('/api/auth/me').expect(200)).body.data;
  browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true, args: ['--disable-background-networking'] });
  page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on('request', req => {
    const url = new URL(req.url());
    if (summaryFixture && url.pathname === '/api/insights/reports/quotations') {
      void req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: {
        summary: [
          { label: 'Quoted amount', value: '9007199254740993.17', unit: 'USD' },
          { label: 'Quoted amount', value: '-12.50', unit: 'EUR' },
          { label: 'Quoted amount', value: null, unit: 'GBP' },
        ], rows: [], total: 0, size: 25, page: 1, snapshot: true,
      } }) });
      return;
    }
    if (url.hostname === 'fonts.googleapis.com' && req.resourceType() === 'stylesheet') {
      void req.respond({ status: 200, contentType: 'text/css', body: '' });
      return;
    }
    void (url.origin === web.origin || ['data:', 'blob:'].includes(url.protocol) ? req.continue() : req.abort());
  });
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', error => failures.push(String(error)));
  page.on('response', response => {
    const url = new URL(response.url());
    if (url.pathname.startsWith('/api/insights') && response.status() >= 400) failures.push(String(response.status()) + ' ' + url.pathname);
  });
  await page.evaluateOnNewDocument((origin, access, refresh, user) => {
    if (location.origin !== origin || localStorage.getItem('slash_crm_access_token')) return;
    localStorage.setItem('slash_crm_user', JSON.stringify(user));
    localStorage.setItem('slash_crm_access_token', access);
    localStorage.setItem('slash_crm_refresh_token', refresh);
  }, web.origin, session.accessToken, session.refreshToken, profile);
});

afterAll(async () => {
  await browser?.close();
  await web?.close();
  await fixture?.app.close();
});

async function responsive(page: Page, subject: string) {
  for (const width of [1366, 768, 390]) {
    await page.setViewport({ width, height: 900, deviceScaleFactor: 1 });
    await page.evaluate(async () => {
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      await Promise.all(document.getAnimations()
        .filter(animation => animation.effect?.getTiming().iterations !== Infinity)
        .map(animation => animation.finished.catch(() => undefined)));
    });
    expect(await page.evaluate(() => {
      const main = document.querySelector('main');
      return document.documentElement.scrollWidth <= window.innerWidth + 1 &&
        (!main || main.scrollWidth <= main.clientWidth + 1);
    })).toBe(true);
    await page.screenshot({ path: join(process.env.SLASH_E2E_RUN_ROOT!, subject + '-' + width + '.png') as `${string}.png` });
  }
}

it('navigates from scoped dashboard data to reports, saves preferences and opens administration across breakpoints', async () => {
  await visit(page, web.origin, '/dashboard', 'Dashboard');
  await show(page, 'My Work');
  await click(page, 'Sales');
  await show(page, 'Lead Overview');
  await show(page, 'View report');
  await responsive(page, 'phase16-sales');
  await click(page, 'View report', 'a');
  await show(page, 'Report category');
  await show(page, 'Sales · Leads');
  await show(page, 'Export CSV');
  await responsive(page, 'phase16-reports');
  await visit(page, web.origin, '/dashboard', 'Dashboard');
  await click(page, 'Customize');
  await show(page, 'Customize dashboard');
  await operation(page, '/api/insights/preferences', 'PUT', () => click(page, 'Save personal layout'));
  await click(page, 'Manage layouts', 'a');
  await show(page, 'Dashboard layouts');
  await show(page, 'Active layout');
  await responsive(page, 'phase16-layouts');
  expect(failures).toEqual([]);
});

it('shows each currency and keeps signed decimal and unavailable summaries intact at all widths', async () => {
  summaryFixture = true;
  await visit(page, web.origin, '/reports?report=quotations', 'Reports');
  await show(page, 'USD');
  await show(page, 'EUR');
  await show(page, 'Unavailable');
  await show(page, 'GBP');
  const display = await page.$$eval('dl dd', elements => elements.map(element => element.textContent));
  expect(display).toEqual(['9007199254740993.17USD', '-12.50EUR', 'UnavailableGBP']);
  await responsive(page, 'phase16-report-units');
  expect(consoleErrors.filter(message => /same key/i.test(message))).toEqual([]);
});
