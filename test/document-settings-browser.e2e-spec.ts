import { withSettingsBrowser } from './e2e/settings-browser-fixture';

const paths = ['/settings/document-numbering', '/settings/quotation-preferences', '/settings/invoice-preferences', '/settings/document-preview'];
const headings = ['Numbering policy', 'Quotation defaults', 'Invoice defaults', 'Preview configuration'];

describe('Phase 9.2 live browser on isolated MySQL', () => {
  it('lays out all four pages, saves numbering and preferences, then previews without allocating', () =>
    withSettingsBrowser('92', async ({ page, db, origin }) => {
      const visit = async (index: number) => {
        try {
          await page.goto(origin + paths[index], { waitUntil: 'domcontentloaded' });
          await page.waitForFunction((title: string) => [...document.querySelectorAll('h2')].some(el => el.textContent === title) &&
            Boolean(document.querySelector('section[aria-labelledby="settings-page-title"] form')), { timeout: 12000 }, headings[index]);
        } catch (error) {
          const visible = await page.evaluate(() => ({ path: location.pathname, width: innerWidth,
            headings: [...document.querySelectorAll('h1,h2,[role="alert"]')].map(el => el.textContent) }));
          throw new Error(paths[index] + ' did not render its form. ' + JSON.stringify(visible), { cause: error });
        }
      };
      const layout = async () => await page.evaluate(() => {
        const scope = document.querySelector('section[aria-labelledby="settings-page-title"]');
        return document.documentElement.scrollWidth <= innerWidth + 1 && Boolean(scope && scope.scrollWidth <= scope.clientWidth + 1);
      });
      const control = async (label: string) => (await page.waitForFunction((name: string) =>
        Array.from(document.querySelectorAll<HTMLLabelElement>('label')).find(el => el.textContent?.trim().startsWith(name))?.control,
      {}, label)).asElement()!;
      const replace = async (label: string, value: string) => {
        const el = await control(label);
        await el.focus();
        await page.keyboard.down('Control');
        await page.keyboard.press('A');
        await page.keyboard.up('Control');
        await page.keyboard.type(value);
      };
      const selectType = async (label: string, arrows: number) => {
        const el = await control('Document type');
        await el.focus();
        for (let i = 0; i < arrows; i++) await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Enter');
        expect(await el.evaluate((button: HTMLElement) => button.textContent?.trim())).toBe(label);
        expect(await el.evaluate((button: HTMLElement) => document.activeElement === button)).toBe(true);
      };
      const submit = async (path: string, method = 'PATCH') => {
        const saved = page.waitForResponse((response: { url(): string; request(): { method(): string } }) =>
          response.url() === origin + '/api/settings/documents/' + path && response.request().method() === method, { timeout: 10000 });
        await page.click('button[type="submit"]');
        const response = await saved;
        expect(response.status()).toBe(200);
        return (await response.json()).data;
      };
      for (const width of [1366, 768, 390]) {
        await page.setViewport({ width, height: 900 });
        for (let index = 0; index < paths.length; index++) {
          await visit(index);
          expect(await layout()).toBe(true);
        }
      }
      const allocations = await db.organizationDocumentNumber.count();
      const counters = await db.businessCodeSequence.findMany({ where: { prefix: { startsWith: 'DOC-' } }, orderBy: { prefix: 'asc' } });
      await visit(0);
      await selectType('Project', 3);
      await replace('Prefix', 'WEBPRJ');
      await submit('numbering/PROJECT');
      expect((await db.organizationDocumentNumbering.findUniqueOrThrow({ where: { documentType: 'PROJECT' } })).prefix).toBe('WEBPRJ');
      await visit(1);
      await replace('Validity days', '47');
      await submit('preferences/QUOTATION');
      expect((await db.organizationDocumentPreference.findUniqueOrThrow({ where: { kind: 'QUOTATION' } })).validityDays).toBe(47);
      await visit(2);
      await replace('Footer notes', 'Browser fixture invoice footer');
      await submit('preferences/INVOICE');
      expect((await db.organizationDocumentPreference.findUniqueOrThrow({ where: { kind: 'INVOICE' } })).footer).toBe('Browser fixture invoice footer');
      await visit(3);
      await selectType('Project', 3);
      const example = await submit('preview', 'POST');
      expect(example.number).toMatch(/^WEBPRJ\//);
      await page.waitForFunction((number: string) => [...document.querySelectorAll('dd')].some(el => el.textContent === number), {}, example.number);
      expect(await layout()).toBe(true);
      await visit(3);
      await selectType('Invoice', 4);
      const invoice = await submit('preview', 'POST');
      expect(invoice.preferences.footer).toBe('Browser fixture invoice footer');
      await page.waitForFunction(() => document.querySelector('main')?.textContent?.includes('Browser fixture invoice footer'));
      expect(await db.organizationDocumentNumber.count()).toBe(allocations);
      expect(await db.businessCodeSequence.findMany({ where: { prefix: { startsWith: 'DOC-' } }, orderBy: { prefix: 'asc' } })).toEqual(counters);
      console.log('PHASE92_BROWSER ' + JSON.stringify({ layouts: 12, widths: [1366, 768, 390], persistedWrites: 3, previewAllocated: false }));
    }), 150000);
});
