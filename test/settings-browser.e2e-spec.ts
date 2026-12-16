import assert from 'node:assert/strict';
import { withSettingsBrowser } from './e2e/settings-browser-fixture';
import { click } from './execution-browser-helpers';

describe('Phase 9.1 live browser on isolated Settings', () => {
  it('uses Settings through the actual API on desktop, tablet and mobile and exercises shared Select', () =>
    withSettingsBrowser('91', async ({ page, db, origin, api, accessToken }) => {
      const generalPath = '/api/settings/general';
      const initial = (await api.get(generalPath).set('Authorization', 'Bearer ' + accessToken).expect(200)).body.data;
      if (initial.dateFormat !== 'DD/MM/YYYY') await api.patch(generalPath).set('Authorization', 'Bearer ' + accessToken)
        .send({ version: initial.version, dateFormat: 'DD/MM/YYYY' }).expect(200);
      const visited: Array<{ width: number; route: string }> = [];
      const settings = [
        ['organization', 'Company profile'], ['general', 'Display and contact preferences'],
        ['finance', 'Financial defaults'], ['taxes', 'Tax codes'], ['bank-accounts', 'Company bank accounts'],
        ['payments', 'Payment methods'], ['audit', 'Settings changes'],
      ];
      for (const width of [1366, 768, 390]) {
        await page.setViewport({ width, height: 900 });
        for (const [section, heading] of settings) {
          const route = '/settings/' + section;
          await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
          try {
            await page.waitForFunction((text: string) => Array.from(document.querySelectorAll('h2')).some(e => e.textContent === text),
              { timeout: 12000 }, heading);
          } catch {
            const actual = await page.evaluate(() => ({ path: location.pathname,
              headings: Array.from(document.querySelectorAll('h1,h2')).map(el => el.textContent) }));
            throw new Error(`Settings ${route} at ${width}px did not show ${heading}. ${JSON.stringify(actual)}`);
          }
          await page.waitForNetworkIdle({ idleTime: 150, timeout: 12000 });
          const layout = await page.evaluate(() => {
            const main = document.querySelector('section[aria-labelledby="settings-page-title"]');
            return { page: document.documentElement.scrollWidth <= innerWidth + 1,
              main: Boolean(main && main.scrollWidth <= main.clientWidth + 1) };
          });
          expect(layout).toEqual({ page: true, main: true });
          visited.push({ width, route });
        }
      }
      await page.goto(origin + '/settings/general', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Array.from(document.querySelectorAll('label')).some(row => row.textContent?.startsWith('Date format')));
      const trigger = await page.waitForFunction(() => {
        const labels = Array.from(document.querySelectorAll<HTMLLabelElement>('label'));
        const input = labels.find(label => label.textContent?.startsWith('Date format'));
        return input ? document.getElementById(input.htmlFor) : null;
      });
      const combo = trigger.asElement()!;
      await combo.focus();
      await page.keyboard.press('ArrowDown');
      expect(await combo.evaluate((el: HTMLElement) => el.getAttribute('aria-expanded'))).toBe('true');
      expect(await combo.evaluate((el: HTMLElement) => Boolean(el.getAttribute('aria-activedescendant')))).toBe(true);
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      expect(await combo.evaluate((el: HTMLElement) => el.textContent?.trim())).toBe('YYYY-MM-DD');
      expect(await combo.evaluate((el: HTMLElement) => document.activeElement === el)).toBe(true);
      await page.click('button[type="reset"]');
      await page.waitForFunction((control: HTMLElement) => control.textContent?.trim() === 'DD/MM/YYYY', {}, combo);
      const selectId = await combo.evaluate((el: HTMLElement) => el.id + '-native');
      await page.evaluate((id: string) => {
        const native = document.getElementById(id) as HTMLSelectElement;
        native.value = '';
        native.dispatchEvent(new Event('change', { bubbles: true }));
      }, selectId);
      await page.click('button[type="submit"]');
      expect(await combo.evaluate((el: HTMLElement) => el.getAttribute('aria-invalid'))).toBe('true');
      expect(await combo.evaluate((el: HTMLElement) => document.activeElement === el)).toBe(true);
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Escape');
      expect(await combo.evaluate((el: HTMLElement) => document.activeElement === el && el.getAttribute('aria-expanded') === 'false')).toBe(true);
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      const saved = page.waitForResponse((response: { url(): string; request(): { method(): string } }) =>
        response.url().endsWith('/api/settings/general') && response.request().method() === 'PATCH');
      await page.click('button[type="submit"]');
      expect((await saved).status()).toBe(200);
      expect((await db.organizationGeneralSettings.findUniqueOrThrow({ where: { profileId: 1 } })).dateFormat).toBe('YYYY-MM-DD');

      await page.setViewport({ width: 1366, height: 900 });
      const catalogRoutes = ['/catalog/courses', '/catalog/offerings'];
      for (const width of [1366, 768, 390]) {
        await page.setViewport({ width, height: 900 });
        for (const route of catalogRoutes) await checkFilterLayout(page, origin, route, true);
      }
      await page.setViewport({ width: 1366, height: 900 });
      const existingRoutes = ['/leads', '/deals', '/users'];
      for (const route of existingRoutes) {
        await checkFilterLayout(page, origin, route, false);
        if (!await page.$('button[role="combobox"][aria-label^="Status"]')) await click(page, 'Filters');
        const elements = await page.waitForFunction(() =>
          Array.from(document.querySelectorAll<HTMLButtonElement>('button[role="combobox"]'))
            .find(button => {
              const label = document.getElementById(button.getAttribute('aria-labelledby') ?? '');
              const name = button.getAttribute('aria-label') ?? label?.textContent?.trim();
              return name?.startsWith('Status') && button.offsetHeight > 0 && !button.disabled;
            }), { timeout: 12000 });
        const control = elements.asElement()!;
        await control.focus();
        assert.equal(await control.evaluate((el: HTMLElement) => document.activeElement === el), true, route + ' filter focus');
        await page.keyboard.press('ArrowDown');
        await page.waitForFunction((button: HTMLElement) => button.getAttribute('aria-expanded') === 'true', { timeout: 3000 }, control);
        await page.keyboard.press('Escape');
        expect(await control.evaluate((button: HTMLElement) => document.activeElement === button)).toBe(true);
      }
      console.log('PHASE91_BROWSER ' + JSON.stringify({ layouts: visited.length, widths: [1366, 768, 390],
        catalogFilterLayouts: 6, representativeSelectRoutes: existingRoutes, settingsPatch: 200, persisted: true }));
    }), 180000);
});

async function checkFilterLayout(page: any, origin: string, route: string, catalog: boolean) {
  await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
  const group = '[role="group"][aria-label="List filters"]';
  await page.waitForSelector(group);
  await page.waitForNetworkIdle({ idleTime: 250, timeout: 12000 });
  const layout = await page.evaluate((selector: string) => {
    const scope = document.querySelector(selector)!;
    const bar = scope.getBoundingClientRect();
    const rects = Array.from(scope.querySelectorAll('button,input:not([type="hidden"])'))
      .filter(el => el.getClientRects().length).map(el => el.getBoundingClientRect());
    return { fits: rects.every(rect => rect.left >= bar.left - 1 && rect.right <= bar.right + 1 && rect.right <= innerWidth + 1),
      overlaps: rects.some((rect, i) => rects.slice(i + 1).some(other => rect.left < other.right &&
        rect.right > other.left && rect.top < other.bottom && rect.bottom > other.top)),
      viewportFits: document.documentElement.scrollWidth <= innerWidth + 1 };
  }, group);
  assert.deepEqual(layout, { fits: true, overlaps: false, viewportFits: true }, route + ' filter layout');
  if (!catalog) return;
  await click(page, 'More filters');
  const dialog = '[role="dialog"] form';
  await page.waitForSelector(dialog);
  for (const label of ['Category', 'Technology', 'Department']) {
    const control = (await page.waitForFunction((name: string) => {
      const label = Array.from(document.querySelectorAll<HTMLLabelElement>('label')).find(el => el.textContent?.trim() === name);
      const button = label?.control as HTMLButtonElement | null;
      return button && !button.disabled ? button : false;
    }, {}, label)).asElement()!;
    await control.focus();
    await page.keyboard.press('ArrowDown');
    const search = await page.waitForSelector(`input[role="combobox"][aria-label="Search ${label}"]:focus`);
    const fits = await search.evaluate((input: HTMLElement, selector: string) => {
      const rect = input.getBoundingClientRect();
      const bar = document.querySelector(selector)!.getBoundingClientRect();
      return rect.left >= bar.left && rect.right <= bar.right && rect.right <= innerWidth && rect.width >= 90;
    }, dialog);
    assert.equal(fits, true, route + ' ' + label + ' search');
    await page.keyboard.press('Escape');
    expect(await control.evaluate((el: HTMLElement) => document.activeElement === el)).toBe(true);
  }
}
