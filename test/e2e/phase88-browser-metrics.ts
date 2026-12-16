const latency = 65;
const intentWindow = 400;

export async function measureDealsNavigation(
  open: (authenticated: boolean) => Promise<{ page: any; context: { close(): Promise<void> } }>,
  origin: string, label: string,
) {
  const results = [];
  for (let repeat = 0; repeat < 3; repeat++) {
    const { page, context } = await open(true);
    try {
      const cdp = await page.createCDPSession();
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false, latency, downloadThroughput: 8_000_000, uploadThroughput: 2_000_000,
      });
      const ready = () => page.waitForFunction((title: string) =>
        document.body.textContent?.includes(title), { timeout: 15000 }, label);
      const observe = async (since: number) => {
        const readyMs = await page.evaluate((start: number) => Math.round(performance.now() - start), since);
        await page.waitForNetworkIdle({ idleTime: 100, timeout: 15000 });
        const network = await page.evaluate((host: string, start: number) => {
          const entries = (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
            .filter(row => row.startTime >= start && row.name.startsWith(host + '/'));
          const javascript = entries.filter(row => new URL(row.name).pathname.endsWith('.js'));
          return {
            javascriptRequests: javascript.length,
            javascriptNetworkRequests: javascript.filter(row => row.transferSize > 0).length,
            javascriptEncodedBytes: javascript.reduce((total, row) => total + (row.transferSize ? row.encodedBodySize : 0), 0),
            apiRequests: entries.filter(row => new URL(row.name).pathname.startsWith('/api/')).length,
            dealApiRequests: entries.filter(row => new URL(row.name).pathname.startsWith('/api/deals')).length,
          };
        }, origin, since);
        return { readyMs, ...network };
      };

      await page.goto(origin + '/deals', { waitUntil: 'domcontentloaded' });
      await ready();
      results.push({ mode: 'coldDirect', ...await observe(0) });
      await page.goto(origin + '/deals', { waitUntil: 'domcontentloaded' });
      await ready();
      results.push({ mode: 'warmDirect', ...await observe(0) });
    } finally { await context.close(); }

    const intent = await open(true);
    try {
      const { page } = intent;
      const cdp = await page.createCDPSession();
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false, latency, downloadThroughput: 8_000_000, uploadThroughput: 2_000_000,
      });
      await page.goto(origin + '/clients', { waitUntil: 'domcontentloaded' });
      const link = 'nav a[href="/deals"]';
      await page.waitForSelector(link, { visible: true });
      await page.waitForNetworkIdle({ idleTime: 150, timeout: 15000 });
      const intentStartMs = await page.$eval(link, (element: HTMLElement) => {
        const start = performance.now();
        element.focus();
        return start;
      });
      await new Promise<void>(resolve => { setTimeout(resolve, intentWindow); });
      const beforeClick = await page.evaluate((start: number) => {
        const entries = (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
          .filter(row => row.startTime >= start);
        return {
          intentJavaScriptRequests: entries.filter(row => new URL(row.name).pathname.endsWith('.js')).length,
          intentApiRequests: entries.filter(row => new URL(row.name).pathname.startsWith('/api/')).length,
        };
      }, intentStartMs);
      expect(beforeClick.intentApiRequests).toBe(0);
      const clickMs = await page.$eval(link, (element: HTMLElement) => {
        const start = performance.now();
        element.click();
        return start;
      });
      await page.waitForFunction((title: string) => location.pathname === '/deals' &&
        document.body.textContent?.includes(title), { timeout: 15000 }, label);
      const readyMs = await page.evaluate((start: number) => Math.round(performance.now() - start), clickMs);
      await page.waitForNetworkIdle({ idleTime: 100, timeout: 15000 });
      const afterClick = await page.evaluate((start: number) => {
        const entries = (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
          .filter(row => row.startTime >= start);
        return {
          javascriptRequests: entries.filter(row => new URL(row.name).pathname.endsWith('.js')).length,
          apiRequests: entries.filter(row => new URL(row.name).pathname.startsWith('/api/')).length,
        };
      }, clickMs);
      results.push({ mode: 'warmShellIntent', readyMs, ...beforeClick, ...afterClick });
    } finally { await intent.context.close(); }
  }
  return { latency, intentWindow, results };
}
