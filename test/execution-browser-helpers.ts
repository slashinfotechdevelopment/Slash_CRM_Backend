import { join } from 'node:path';
import type { Page } from 'puppeteer-core';

export async function click(page: Page, text: string, tag = 'button') {
  const element = await page.waitForFunction((label, selector) => Array.from(document.querySelectorAll<HTMLElement>(selector))
    .find(row => row.textContent?.trim() === label && !('disabled' in row && row.disabled) && row.getClientRects().length),
  { timeout: 15000 }, text, tag);
  await (element.asElement() as import('puppeteer-core').ElementHandle<Element>).click();
  await element.dispose();
}

export async function visit(page: Page, origin: string, url: string, heading: string) {
  await page.goto(origin + url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(value => document.querySelector('h1')?.textContent?.includes(value),
    { timeout: 15000 }, heading);
}

export async function select(page: Page, title: string, value: string, scope = 'body') {
  const control = await page.waitForFunction((label, selected, scope) => {
    const row = Array.from(document.querySelectorAll<HTMLLabelElement>(scope + ' label'))
      .find(item => item.firstChild?.textContent?.trim() === label);
    const nested = row?.querySelector('select');
    const linked = row?.control;
    const input = nested ?? (linked instanceof HTMLSelectElement ? linked :
      linked?.id ? document.getElementById(linked.id + '-native') : null);
    return input instanceof HTMLSelectElement && Array.from(input.options).some(option => option.value === selected)
      ? input : null;
  }, { timeout: 15000 }, title, value, scope);
  const input = control.asElement() as import('puppeteer-core').ElementHandle<HTMLSelectElement> | null;
  if (!input) throw new Error('Missing select ' + title);
  expect(await input.select(value)).toContain(value);
  await control.dispose();
}

export async function field(page: Page, title: string, value: string) {
  const node = await page.waitForFunction(label => Array.from(document.querySelectorAll('label'))
    .find(row => row.firstChild?.textContent?.trim() === label)?.querySelector<HTMLInputElement | HTMLTextAreaElement>('input,textarea'),
  { timeout: 15000 }, title);
  await node.asElement()!.type(value);
  await node.dispose();
}

export async function operation(page: Page, path: string, method: string, trigger: () => Promise<void>) {
  const observed = page.waitForResponse(res => new URL(res.url()).pathname === path && res.request().method() === method,
    { timeout: 55000 });
  await trigger();
  const response = await observed.catch(async () => {
    const form = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLInputElement>('input:invalid, textarea:invalid, select:invalid'))
      .filter(input => input.getClientRects().length).map(input => ({ name: input.name, message: input.validationMessage })));
    throw new Error(method + ' ' + path + ' was not submitted. Invalid controls: ' + JSON.stringify(form));
  });
  if (!response.ok()) {
    const failure = await response.json().catch(() => ({}));
    throw new Error(method + ' ' + path + ' returned ' + response.status() + ' ' + String(failure.message ?? ''));
  }
  return response;
}

export async function responsive(page: Page, tag: string) {
  for (const width of [1366, 768, 390]) {
    await page.setViewport({ width, height: 900, deviceScaleFactor: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    if (process.env.SLASH_E2E_RUN_ROOT) await page.screenshot({
      path: join(process.env.SLASH_E2E_RUN_ROOT, tag + '-' + width + '.png') as `${string}.png`, fullPage: true,
    });
  }
}

export async function show(page: Page, text: string) {
  await page.waitForFunction(value => document.body.innerText.includes(value), { timeout: 16000 }, text);
}
