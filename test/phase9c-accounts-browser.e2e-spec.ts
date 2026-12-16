import { randomUUID } from 'node:crypto';
import { withSettingsBrowser } from './e2e/settings-browser-fixture';

const settings = ['organization', 'general', 'finance', 'taxes', 'bank-accounts', 'payments', 'audit', 'document-numbering',
  'quotation-preferences', 'invoice-preferences', 'document-preview'];

describe('Phase 9C isolated web application', () => {
  it('creates an employee and preserves client and Settings pages at responsive widths', () =>
    withSettingsBrowser('9c', async ({ page, db, origin }) => {
      const department = await db.department.findUniqueOrThrow({ where: { code: 'MANAGEMENT' } });
      const role = await db.role.findUniqueOrThrow({ where: { code: 'HR' } });
      const administrator = await db.user.findFirstOrThrow({
        where: { userType: { code: 'SUPER_ADMIN' }, status: 'ACTIVE' }, select: { id: true },
      });
      const customer = await db.client.create({
        data: {
          code: 'BROWSER-' + randomUUID().slice(0, 8), type: 'INDIVIDUAL',
          displayName: 'Browser fixture client', individualName: 'Browser fixture client',
          departmentId: department.id, createdById: administrator.id,
        },
      });
      const controlled = (name: string, dialog = false) => page.waitForFunction((label: string, modal: boolean) => {
        const parent = modal ? document.querySelector('[role=dialog]') : document;
        return Array.from(parent?.querySelectorAll<HTMLLabelElement>('label') ?? []).find(el => el.textContent?.trim().startsWith(label))?.control;
      }, { timeout: 12000 }, name, dialog);
      const openEmployee = async () => {
        await page.waitForFunction(() => Array.from(document.querySelectorAll('button'))
          .find(el => el.textContent?.trim() === 'Add Employee'), { timeout: 12000 })
          .then((handle: { asElement(): { click(): Promise<void> } }) => handle.asElement().click());
        await page.waitForSelector('[role=dialog]', { timeout: 12000 });
      };
      const goto = (route: string) => page.goto(origin + route, { waitUntil: 'domcontentloaded' });
      const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
      const assertNoClientLogin = async () => {
        await page.waitForFunction(() => Array.from(document.querySelectorAll('[role=tab],button')).some(el => el.textContent?.includes('Contacts')));
        expect(await page.evaluate(() => Array.from(document.querySelectorAll('[role=tab],button'))
          .some(el => /login association|link existing login|unlink login/i.test(el.textContent ?? '')))).toBe(false);
      };
      await page.setViewport({ width: 1366, height: 900 });
      await goto('/users');
      await openEmployee();
      expect(await page.evaluate(() => document.querySelector('[role=dialog]')?.textContent?.includes('Account Type'))).toBe(false);
      const email = 'phase9c-web-' + randomUUID().slice(0, 8) + '@example.invalid';
      for (const [name, value] of [['Full Name', 'Phase 9C browser employee'], ['Email Address', email], ['Job designation', 'Fixture employee']]) {
        const control = (await controlled(name, true)).asElement()!;
        await control.focus();
        await page.keyboard.type(value);
      }
      const division = (await controlled('Department', true)).asElement()!;
      await division.focus();
      await page.keyboard.press('ArrowDown');
      const departmentOption = (await page.waitForFunction((code: string) =>
        Array.from(document.querySelectorAll('[role=option]')).find(el => el.textContent?.includes(code)), {}, department.code)).asElement()!;
      await departmentOption.click();
      const staffRole = (await page.waitForFunction((name: string) =>
        Array.from(document.querySelectorAll<HTMLLabelElement>('[role=dialog] label'))
          .find(el => el.textContent?.includes(name) && el.querySelector('[type=checkbox]'))?.querySelector('[type=checkbox]'), {}, role.name)).asElement()!;
      await staffRole.click();
      const saved = page.waitForResponse((r: { url(): string; request(): { method(): string } }) =>
        r.url() === origin + '/api/users' && r.request().method() === 'POST', { timeout: 12000 });
      await page.click('[role=dialog] button[type=submit]');
      expect((await saved).status()).toBe(201);
      const member = await db.user.findUniqueOrThrow({ where: { email }, include: { userType: true, departments: true, userRoles: true, employeeProfile: true } });
      expect(member).toMatchObject({ userType: { code: 'EMPLOYEE' }, departments: [{ departmentId: department.id, isPrimary: true }],
        userRoles: [{ roleId: role.id }], employeeProfile: { designation: 'Fixture employee' } });
      for (const width of [1366, 768, 390]) {
        await page.setViewport({ width, height: 900 });
        await goto('/users');
        await page.waitForFunction(() => Array.from(document.querySelectorAll('h1')).some(el => /user/i.test(el.textContent ?? '')));
        expect(await noOverflow()).toBe(true);
        await openEmployee();
        expect(await noOverflow()).toBe(true);
        await goto('/users/' + member.id);
        await page.waitForFunction(() => document.body.textContent?.includes('Phase 9C browser employee'));
        expect(await noOverflow()).toBe(true);
        await goto('/clients/' + customer.id);
        await assertNoClientLogin();
        expect(await noOverflow()).toBe(true);
      }
      await page.setViewport({ width: 1366, height: 900 });
      for (const route of settings) {
        await goto('/settings/' + route);
        await page.waitForSelector('section[aria-labelledby="settings-page-title"] h1', { timeout: 12000 });
        expect(await noOverflow()).toBe(true);
      }
      console.log('PHASE9C_BROWSER ' + JSON.stringify({ widths: [1366, 768, 390], userAndClientLayouts: 12,
        settingsPages: settings.length, createdEmployeePersisted: true }));
    }), 180000);

  it('uses the actual OTP flow for a transitioned Admin and preserves current route access', () =>
    withSettingsBrowser('9c', async ({ page, origin, api, accessToken }) => {
      await page.setViewport({ width: 768, height: 900 });
      const tasks = page.waitForResponse((r: { url(): string }) => r.url().startsWith(origin + '/api/tasks?'), { timeout: 15000 });
      await page.goto(origin + '/tasks', { waitUntil: 'domcontentloaded' });
      expect((await tasks).status()).toBe(200);
      await page.goto(origin + '/settings/document-numbering', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Array.from(document.querySelectorAll('h2')).some(el => el.textContent === 'Access Restricted'),
        { timeout: 12000 });
      const me = (await api.get('/api/auth/me').set('Authorization', 'Bearer ' + accessToken).expect(200)).body.data;
      expect(me).toMatchObject({ userCode: 'A001', userType: { code: 'EMPLOYEE' }, roles: [{ code: 'ADMIN' }] });
    }, 'A001'), 100000);
});
