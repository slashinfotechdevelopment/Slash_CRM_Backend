import { withSettingsBrowser } from './e2e/settings-browser-fixture';

const widths = [1366, 768, 390];
const css = (value: string) => value.replace(/["\\]/g, '\\$&');

describe('quotation browser flows at desktop, tablet and mobile widths', () => {
  it('renders list, full editor, approval queue and settings, and saves a previewed draft without allocating a number', () =>
    withSettingsBrowser('101', async ({ page, db, origin }) => {
      const before = await db.organizationDocumentNumber.count();
      const employee = await db.userDepartment.findFirstOrThrow({ where: { department: { status: 'ACTIVE', deletedAt: null,
        businessClients: { some: { status: 'ACTIVE', deletedAt: null } } }, user: { status: 'ACTIVE', deletedAt: null,
        userType: { code: 'EMPLOYEE', status: 'ACTIVE' }, employeeProfile: { isNot: null } } },
        select: { userId: true, departmentId: true } });
      const client = await db.client.findFirstOrThrow({ where: { status: 'ACTIVE', deletedAt: null, departmentId: employee.departmentId },
        orderBy: { displayName: 'asc' } });
      const navigate = async (path: string, heading: string) => {
        await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction((heading: string) => [...document.querySelectorAll('h1')].some(row => row.textContent?.trim() === heading),
          { timeout: 12000 }, heading);
      };
      const checkLayout = async () => expect(await page.evaluate(() =>
        document.documentElement.scrollWidth <= window.innerWidth + 2)).toBe(true);
      const button = async (label: string) => {
        const control = await page.waitForFunction((label: string) => [...document.querySelectorAll('button')]
          .find(row => row.textContent?.trim() === label && !row.disabled), { timeout: 12000 }, label);
        await control.asElement()?.click();
      };
      const field = async (name: string) => {
        await page.waitForFunction((name: string) => [...document.querySelectorAll('label')].some(row =>
          row.textContent?.replace(/\*$/, '').trim() === name && !!row.htmlFor && !!document.getElementById(row.htmlFor)),
        { timeout: 12000 }, name);
        return page.evaluate((name: string) => [...document.querySelectorAll('label')].find(row =>
          row.textContent?.replace(/\*$/, '').trim() === name)?.htmlFor, name) as Promise<string>;
      };
      for (const width of widths) {
        await page.setViewport({ width, height: 900 });
        await navigate('/quotations', 'Quotations');
        await checkLayout();
        await navigate('/quotations/new', 'Create quotation');
        await checkLayout();
        await navigate('/quotations/pending-approvals', 'Pending approvals');
        await checkLayout();
        await navigate('/settings/quotation-approval-rules', 'Quotation Approval Rules');
        await checkLayout();
      }
      await navigate('/quotations/new?clientId=' + client.id, 'Create quotation');
      const pick = async (title: string, id: string) => {
        const selector = 'select[id="' + css(await field(title) + '-native') + '"]';
        await page.waitForFunction((selector: string, id: string) => {
          const control = document.querySelector<HTMLSelectElement>(selector);
          return control && !control.disabled && [...control.options].some(option => option.value === id);
        }, { timeout: 12000 }, selector, id);
        await page.select(selector, id);
      };
      await pick('Owning department', employee.departmentId);
      await pick('Prepared by', employee.userId);
      await page.type('[id="' + css(await field('Subject')) + '"]', 'Browser isolated quotation');
      await button('Add item');
      await page.type('[id="' + css(await field('Description')) + '"]', 'Browser line');
      await page.type('[id="' + css(await field('Rate')) + '"]', '123.45');
      const preview = page.waitForResponse((r: { url(): string; status(): number }) => r.url().endsWith('/api/quotations/preview'), { timeout: 12000 });
      await button('Commercial preview');
      expect((await preview).status()).toBe(200);
      await page.waitForFunction(() => [...document.querySelectorAll('h2')].some(row => row.textContent === 'Calculation summary'));
      const saved = page.waitForResponse((r: { url(): string; request(): { method(): string } }) =>
        r.url().endsWith('/api/quotations') && r.request().method() === 'POST', { timeout: 12000 });
      await button('Save draft');
      expect((await saved).status()).toBe(201);
      await page.waitForFunction(() => [...document.querySelectorAll('h1')].some(row => row.textContent === 'Browser isolated quotation'));
      await checkLayout();
      const read = await db.quotationRevision.findFirstOrThrow({ where: { subject: 'Browser isolated quotation' },
        orderBy: { createdAt: 'desc' }, include: { quotation: true } });
      expect(read.quotation.number).toBeNull();
      expect(read.grandTotal.toFixed(2)).toBe('123.45');
      expect(await db.organizationDocumentNumber.count()).toBe(before);
    }), 110000);
});
