import puppeteer, { type ElementHandle } from 'puppeteer-core';
import { dealFixture } from './deal-fixture';
import { serveBrowserBuild } from './e2e/phase88-browser-server';
import { measureDealsNavigation } from './e2e/phase88-browser-metrics';


describe('Phase 8.8 production browser and isolated API', () => {
  it('measures cold and warm Deals navigation and converts a qualified Lead through the real API', async () => {
    const directory = process.env.SLASH_PHASE88_WEB_BUILD;
    if (!directory) throw new Error('Provide a Vite production build in SLASH_PHASE88_WEB_BUILD.');
    const f = await dealFixture();
    let web: Awaited<ReturnType<typeof serveBrowserBuild>> | undefined;
    let browser: { close(): Promise<void> } | undefined;
    try {
      const label = 'Browser performance fixture';
      const lead = await f.lead({ serviceOfferingId: f.fixed.id });
      const customer = await f.client('Browser match client', { phone: lead.phone });
      await f.addDeal(customer.id, f.fixed.id, { title: label });
      await f.app.listen(0, '127.0.0.1');
      web = await serveBrowserBuild(directory, await f.app.getUrl());
      const chrome = await puppeteer.launch({
        headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
      });
      browser = chrome;
      const origin = web.origin;
      const open = async (authenticated: boolean, width = 1360) => {
        const context = await chrome.createBrowserContext();
        const page = await context.newPage();
        await page.setViewport({ width, height: 900 });
        if (authenticated) await page.evaluateOnNewDocument((token: string) => {
          localStorage.setItem('slash_crm_access_token', token);
        }, f.manager.token);
        return { context, page };
      };
      const candidate = await measureDealsNavigation(open, origin, label);
      let control;
      if (process.env.SLASH_PHASE88_WEB_CONTROL) {
        const prior = await serveBrowserBuild(process.env.SLASH_PHASE88_WEB_CONTROL, await f.app.getUrl());
        try {
          control = await measureDealsNavigation(open, prior.origin, label);
        } finally {
          await prior.close();
        }
      }
      const { context, page } = await open(true, 390);
      try {
        await page.goto(origin + '/leads/' + lead.id, { waitUntil: 'domcontentloaded' });
        const click = async (label: string) => {
          const result = await page.waitForFunction((text: string) =>
            Array.from(document.querySelectorAll('button')).find(button =>
              button.textContent?.includes(text) && button.getBoundingClientRect().width > 0) || false,
          { timeout: 15000 }, label);
          const element = result.asElement() as ElementHandle<HTMLButtonElement> | null;
          if (!element) throw new Error('Expected button ' + label);
          await element.click();
        };
        await click('Convert to deal');
        await click('Browser match client');
        await click('Review terms');
        const http = page.waitForResponse((response: { url(): string; request(): { method(): string } }) =>
          response.url() === origin + '/api/leads/' + lead.id + '/convert' && response.request().method() === 'POST');
        await click('Confirm conversion');
        expect((await http).status()).toBe(200);
        const saved = await f.prisma.deal.findUniqueOrThrow({ where: { sourceLeadId: lead.id } });
        expect(saved.clientId).toBe(customer.id);
        expect(saved.status).toBe('DRAFT');
        await page.waitForFunction((path: string) => location.pathname === path, { timeout: 15000 }, '/deals/' + saved.id);
        await page.waitForFunction(() => document.body.textContent?.includes('Draft commercial terms'), { timeout: 15000 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      } finally { await context.close(); }
      console.log('PHASE88_BROWSER_METRICS ' + JSON.stringify({ candidate, control, conversionStatus: 200, persisted: true, mobileWidth: 390 }));
    } finally {
      await browser?.close();
      await web?.close();
      await f.app.close();
    }
  }, 180000);
});
