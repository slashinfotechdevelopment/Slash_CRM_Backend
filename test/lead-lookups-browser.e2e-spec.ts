import { randomInt, randomUUID } from 'node:crypto';
import type { Page } from 'puppeteer-core';
import { withSettingsBrowser } from './e2e/settings-browser-fixture';
import { createPhase83Fixture } from './phase83-fixture';

function observe(page: Page) {
  const lookupRequests: string[] = [];
  const lookupStatuses: number[] = [];
  const stageStatuses: number[] = [];
  const isLookup = (url: string) => ['/api/users', '/api/departments'].includes(new URL(url).pathname);
  page.on('request', request => { if (isLookup(request.url())) lookupRequests.push(new URL(request.url()).pathname); });
  page.on('response', response => {
    if (isLookup(response.url())) lookupStatuses.push(response.status());
    if (new URL(response.url()).pathname.includes('/pipeline/stages')) stageStatuses.push(response.status());
  });
  return { lookupRequests, lookupStatuses, stageStatuses };
}

async function visitLeads(page: Page, origin: string, id: string, name: string) {
  await page.setCacheEnabled(false);
  await page.goto(origin + '/leads', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(label => document.body?.innerText.includes(label), { timeout: 20000 }, name);
  await page.waitForNetworkIdle({ idleTime: 250, timeout: 12000 });
  await page.goto(origin + '/leads/' + id, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(label => document.body?.innerText.includes(label), { timeout: 20000 }, name);
  await page.waitForNetworkIdle({ idleTime: 250, timeout: 12000 });
}

it('keeps restricted Lead views working and fetches assignment lists only for actors with their grants', async () => {
  const f = await createPhase83Fixture();
  try {
    await f.grant(f.scoped.id, 'leads.view', 'OWN');
    await f.grant(f.scoped.id, 'leads.update', 'OWN');
    const tag = randomUUID().slice(0, 8);
    const phone = String(randomInt(9100000000, 9699999999));
    const lead = await f.prisma.lead.create({ data: {
      leadCode: 'LOOK-' + tag, leadName: 'Lookup fixture ' + tag, phone, normalizedPhone: phone,
      createdById: f.scoped.id, departmentId: f.valid.departmentId,
    } });
    await f.api(f.scoped.token).get('/api/users').expect(403);
    await f.api(f.scoped.token).get('/api/departments').expect(403);
    await withSettingsBrowser('91', async ({ page, origin }) => {
      const result = observe(page);
      await visitLeads(page, origin, lead.id, lead.leadName);
      expect(result.lookupRequests).toEqual([]);
      expect(result.stageStatuses).toEqual([200, 200]);
    }, f.scoped.user.userCode);
    await withSettingsBrowser('91', async ({ page, origin }) => {
      const result = observe(page);
      await visitLeads(page, origin, lead.id, lead.leadName);
      expect(result.lookupRequests.sort()).toEqual(['/api/departments', '/api/departments', '/api/users', '/api/users']);
      expect(result.lookupStatuses).toEqual([200, 200, 200, 200]);
      expect(result.stageStatuses).toEqual([200, 200]);
    });
  } finally { await f.app.close(); }
}, 180000);
