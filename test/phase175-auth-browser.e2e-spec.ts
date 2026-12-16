import { JwtService } from '@nestjs/jwt';
import puppeteer from 'puppeteer-core';
import { click, operation } from './execution-browser-helpers';
import { createPhase83Fixture } from './phase83-fixture';
import { serveBrowserBuild } from './e2e/phase88-browser-server';

const { waitForMail, clearMail } = require('./e2e/mail.cjs') as {
  waitForMail: (email: string) => Promise<{ text: string }[]>; clearMail: () => void;
};

it('uses the mobile login form, refreshes an expired employee session and revokes it on logout', async () => {
  const f = await createPhase83Fixture();
  let browser: Awaited<ReturnType<typeof puppeteer.launch>> | undefined;
  let web: Awaited<ReturnType<typeof serveBrowserBuild>> | undefined;
  try {
    await f.grant(f.manager.id, 'dashboard.view', 'OWN');
    await f.app.listen(0, '127.0.0.1');
    web = await serveBrowserBuild(process.env.SLASH_PHASE88_WEB_BUILD!, await f.app.getUrl());
    const origin = web.origin;
    browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
      headless: true, args: ['--disable-background-networking'] });
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 850 });
    await page.setRequestInterception(true);
    page.on('request', request => {
      const url = new URL(request.url());
      void (url.origin === origin || ['data:', 'blob:'].includes(url.protocol) ? request.continue() : request.abort());
    });

    clearMail();
    await page.goto(origin + '/dashboard', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('input[type=email]');
    await page.type('input[type=email]', f.manager.user.email);
    const send = page.waitForResponse(response => new URL(response.url()).pathname === '/api/auth/send-otp');
    await page.click('button[type=submit]');
    expect((await send).status()).toBe(200);
    const passcode = (await waitForMail(f.manager.user.email))[0]?.text.match(/\b[1-9]\d{5}\b/)?.[0];
    expect(passcode).toBeDefined();
    await page.waitForSelector('input[maxlength="6"]');
    await page.type('input[maxlength="6"]', passcode!);
    const verification = page.waitForResponse(response => new URL(response.url()).pathname === '/api/auth/verify-otp');
    await page.click('button[type=submit]');
    expect((await verification).status()).toBe(200);
    await page.waitForFunction(() => location.pathname === '/dashboard' && localStorage.getItem('slash_crm_access_token'));
    const session = await page.evaluate(() => ({
      access: localStorage.getItem('slash_crm_access_token')!,
      refresh: localStorage.getItem('slash_crm_refresh_token')!,
    }));
    const jwt = f.app.get(JwtService);
    const { exp: _expiry, iat: _issued, ...payload } = jwt.decode<Record<string, unknown>>(session.access);
    const expired = jwt.sign(payload, { expiresIn: -1 });
    await page.evaluate(token => localStorage.setItem('slash_crm_access_token', token), expired);
    const renewal = page.waitForResponse(response => new URL(response.url()).pathname === '/api/auth/refresh');
    await page.reload({ waitUntil: 'domcontentloaded' });
    expect((await renewal).status()).toBe(200);
    await page.waitForFunction(previous => localStorage.getItem('slash_crm_refresh_token') !== previous, {}, session.refresh);
    const rotated = await page.evaluate(() => localStorage.getItem('slash_crm_refresh_token')!);

    await page.setViewport({ width: 1366, height: 850 });
    await page.waitForSelector('button[aria-label="Sign Out"]', { visible: true });
    await page.click('button[aria-label="Sign Out"]');
    await operation(page, '/api/auth/logout', 'POST', () => click(page, 'Sign Out', '[aria-modal=true] button'));
    await page.waitForFunction(() => location.pathname === '/login' && !localStorage.getItem('slash_crm_access_token'));
    await f.api().post('/api/auth/refresh').send({ refreshToken: rotated }).expect(401);
  } finally {
    await browser?.close();
    await web?.close();
    await f.app.close();
  }
}, 120000);


