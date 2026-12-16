import assert from 'node:assert/strict';
import type { Page } from 'puppeteer-core';
import type { Test } from 'supertest';

const { clearMail, waitForMail } = require('./e2e/mail.cjs') as {
  clearMail: () => void;
  waitForMail: (email: string) => Promise<{ text: string }[]>;
};

export async function authenticate(page: Page, server: { post(path: string): Test }, origin: string, email: string) {
  clearMail();
  await server.post('/api/auth/send-otp').send({ email }).expect(200);
  const otp = (await waitForMail(email))[0]?.text.match(/\b[1-9]\d{5}\b/)?.[0];
  assert.ok(otp, 'OTP was not captured by the isolated mail transport');
  const { body } = await server.post('/api/auth/verify-otp').send({ email, otp }).expect(200);
  await page.evaluateOnNewDocument((allowedOrigin, accessToken, refreshToken) => {
    if (location.origin !== allowedOrigin) return;
    if (!localStorage.getItem('slash_crm_access_token')) {
      localStorage.setItem('slash_crm_access_token', accessToken);
      localStorage.setItem('slash_crm_refresh_token', refreshToken);
    }
  }, origin, body.data.accessToken, body.data.refreshToken);
}

export async function textVisible(page: Page, snippet: string) {
  await page.waitForFunction(text => document.body.innerText.includes(text), { timeout: 10000 }, snippet)
    .catch(() => { throw new Error('Missing visible content: ' + snippet); });
}

export async function openFinance(page: Page, origin: string, route: string, content: string) {
  await page.setViewport({ width: 1366, height: 768 });
  const response = await page.goto(origin + route, { waitUntil: 'networkidle2' });
  expect(response?.status()).toBe(200);
  expect(new URL(page.url()).pathname).not.toBe('/login');
  await textVisible(page, content);
  for (const viewport of [{ width: 1366, height: 768 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
    await page.setViewport(viewport);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2)).toBe(true);
  }
  await page.setViewport({ width: 1366, height: 768 });
}

export function financialErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error instanceof Error ? error.name : 'Browser page error'));
  page.on('console', message => {
    if (message.type() === 'error') errors.push('Browser console error');
  });
  page.on('response', response => {
    const { pathname } = new URL(response.url());
    if (response.status() >= 500 || (pathname.startsWith('/assets/') && response.status() >= 400)) {
      errors.push(response.status() + ' ' + pathname.replace(/\/checkout\/[^/]+/, '/checkout/[redacted]'));
    }
    if (pathname.startsWith('/api/') && [401, 403].includes(response.status())) errors.push(response.status() + ' ' + pathname.replace(/c[a-z0-9]{20,}/g, '[id]'));
  });
  return errors;
}

export async function clickButton(page: Page, label: string, rowText?: string) {
  const result = await page.waitForFunction((text, row) =>
    [...document.querySelectorAll('button')].find(button => button.textContent?.trim() === text &&
      !button.disabled && button.getClientRects().length && (!row || button.closest('tr')?.innerText.includes(row))) ?? null,
  { timeout: 12000 }, label, rowText);
  const button = await result.asElement()?.toElement('button');
  assert.ok(button, 'Missing enabled button ' + label);
  await button.click();
  await button.dispose();
}

export async function selectValue(page: Page, label: string, value: string) {
  const result = await page.waitForFunction((text, key) =>
    [...document.querySelectorAll('select')].find(select =>
      select.closest('label')?.innerText.startsWith(text) && [...select.options].some(option => option.value === key)),
  { timeout: 12000 }, label, value);
  const select = result.asElement();
  assert.ok(select, 'Missing selectable option for ' + label);
  await select.select(value);
  await select.dispose();
}

export async function browserAction(page: Page, endpoint: string, status: number, submit: () => Promise<unknown>, method = 'POST') {
  const [response] = await Promise.all([
    page.waitForResponse(res => new URL(res.url()).pathname.replace(/\/$/, '') === '/api/' + endpoint &&
      res.request().method() === method, { timeout: 15000 })
      .catch(() => { throw new Error('Browser did not complete ' + method + ' ' + endpoint.replace(/c[a-z0-9]{20,}/g, '[id]')); }),
    submit(),
  ]);
  expect({ endpoint: endpoint.replace(/c[a-z0-9]{20,}/g, '[id]'), status: response.status() })
    .toEqual({ endpoint: endpoint.replace(/c[a-z0-9]{20,}/g, '[id]'), status });
  return (await response.json()).data;
}

