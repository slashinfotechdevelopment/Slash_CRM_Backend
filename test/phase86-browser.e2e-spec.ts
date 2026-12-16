import { randomInt } from 'node:crypto';
import puppeteer, { type Browser, type ElementHandle } from 'puppeteer-core';
import { createPhase83Fixture, freePlan } from './phase83-fixture';
import { serveBrowserBuild } from './e2e/phase88-browser-server';

describe('Phase 8.6 browser with actual isolated API', () => {
  it('loads scoped catalog options and creates a classified Lead through the existing web form', async () => {
    const build = process.env.SLASH_PHASE88_WEB_BUILD;
    if (!build) throw new Error('Provide the isolated E2E frontend build.');
    const f = await createPhase83Fixture();
    let server: Awaited<ReturnType<typeof serveBrowserBuild>> | undefined;
    let browser: Browser | undefined;
    try {
      const [index] = await f.prisma.$queryRaw<{ count: bigint }[]>`
        SELECT COUNT(*) count FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='leads' AND INDEX_NAME='uq_lead_phone_enquiry_scope'
      `;
      expect(Number(index.count)).toBe(2);
      for (const action of ['view', 'create']) await f.grant(f.manager.id, 'leads.' + action);
      const item = await f.create();
      const path = f.root + '/' + item.id;
      await f.api().patch(path + '/status').send({ status: 'ACTIVE' }).expect(200);
      const plan = (await f.api().post(path + '/plans').send(freePlan).expect(201)).body.data;
      await f.api().patch(path + '/plans/' + plan.id + '/status').send({ status: 'ACTIVE' }).expect(200);
      await f.app.listen(0, '127.0.0.1');
      server = await serveBrowserBuild(build, await f.app.getUrl());
      const origin = server.origin;
      browser = await puppeteer.launch({
        headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
      });
      const page = await browser.newPage();
      await page.setRequestInterception(true);
      page.on('request', request => {
        const url = new URL(request.url());
        void (url.origin === origin || url.protocol === 'data:' || url.protocol === 'blob:'
          ? request.continue() : request.abort());
      });
      await page.evaluateOnNewDocument((token: string) => {
        localStorage.setItem('slash_crm_access_token', token);
      }, f.manager.token);
      await page.goto(origin + '/leads', { waitUntil: 'domcontentloaded' });
      async function clickText(label: string, exact = true, selector = 'button') {
        const handle = await page.waitForFunction((text: string, whole: boolean, elements: string) =>
          Array.from(document.querySelectorAll(elements)).find(element =>
            element.getBoundingClientRect().width > 0 &&
            (whole ? element.textContent?.trim() === text : element.textContent?.includes(text))) || false,
        { timeout: 12000 }, label, exact, selector);
        const element = handle.asElement() as ElementHandle<Element> | null;
        if (!element) throw new Error('Missing button ' + label);
        await element.click();
      }
      async function labeledControl(label: string) {
        const found = await page.waitForFunction((field: string) => {
          const label = Array.from(document.querySelectorAll<HTMLLabelElement>('[role=dialog] label'))
            .find(item => item.textContent?.trim().replace(/\s+\*$/, '') === field);
          const control = label?.control;
          return control && control.getBoundingClientRect().width > 0 && !control.matches(':disabled') ? control : null;
        }, { timeout: 12000 }, label);
        const control = found.asElement() as ElementHandle<HTMLElement> | null;
        if (!control) throw new Error('Missing control ' + label);
        return control;
      }

      async function choose(label: string, code: string) {
        await (await labeledControl(label)).click();
        await clickText(code, false, '[role="option"]');
      }
      await clickText('New Lead');
      const category = await f.prisma.serviceCategory.findUniqueOrThrow({ where: { id: f.valid.categoryId } });
      await page.type('input[aria-label="Find service category"]', category.code);
      await choose('Service category', category.code);
      await choose('Offering', item.code);
      await choose('Plan', plan.code);
      const phone = String(randomInt(9100000000, 9699999999));
      await (await labeledControl('Lead Full Name')).focus();
      await page.keyboard.type('Isolated browser Lead');
      await (await labeledControl('Contact Phone')).focus();
      await page.keyboard.type(phone);
      const created = page.waitForResponse((response: { url(): string; status(): number; request(): { method(): string } }) =>
        response.url() === origin + '/api/leads' && response.request().method() === 'POST', { timeout: 12000 });
      await clickText('Create Lead');
      expect((await created).status()).toBe(201);
      const row = await f.prisma.lead.findFirstOrThrow({ where: { normalizedPhone: '+91' + phone } });
      expect(row).toMatchObject({ serviceOfferingId: item.id, offeringPlanId: plan.id });
    } finally {
      await browser?.close();
      await server?.close();
      await f.app.close();
    }
  }, 55000);
});
