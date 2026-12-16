import { randomUUID } from 'node:crypto';
import type { Page } from 'puppeteer-core';
import { projects, tasks, work, changes, executionFixture } from './execution-fixture';
import { click, field, operation, responsive, select, show, visit } from './execution-browser-helpers';
import { withSettingsBrowser } from './e2e/settings-browser-fixture';
import { rules } from './quotation-fixture';

describe('Phase 11.1 browser workflows', () => {
  let f: Awaited<ReturnType<typeof executionFixture>>, editor: string, reviewer: string;
  beforeAll(async () => {
    f = await executionFixture();
    const taskRole = await f.prisma.role.upsert({ where: { code: 'PROJECT_MANAGER' }, update: {},
      create: { code: 'PROJECT_MANAGER', name: 'Isolated Project Manager' }, select: { id: true } });
    await f.prisma.userRole.create({ data: { userId: f.manager.id, roleId: taskRole.id } });
    [editor, reviewer] = await Promise.all([f.manager.id, f.scoped.id].map(async id =>
      (await f.prisma.user.findUniqueOrThrow({ where: { id }, select: { userCode: true } })).userCode));
  }, 55000);
  afterAll(async () => { await f?.app.close(); });

  it('turns an accepted quotation into a planned Project with team, milestone, Task, and approved tracked work', async () => {
    const source = await f.acceptance(), title = 'Browser Project ' + randomUUID().slice(0, 6);
    let id: string, taskId: string, logId: string;
    await withSettingsBrowser('111', async ({ page: browser, origin }) => {
      const page = browser as Page;
      await visit(page, origin, '/execution/projects/new', 'New Development Project');
      await select(page, 'Accepted quotation', source.id);
      await page.waitForSelector('fieldset input[type="checkbox"]');
      await page.click('fieldset input[type="checkbox"]');
      await field(page, 'Project name', title);
      await select(page, 'Department', f.departmentId);
      await select(page, 'Project manager', f.manager.id);
      await responsive(page, 'project-create');
      const draft = await operation(page, projects, 'POST', () => click(page, 'Create Project draft'));
      id = (await draft.json()).data.id;
      await show(page, title);
      await select(page, 'Change status', 'PLANNED');
      await operation(page, projects + '/' + id + '/lifecycle', 'POST', () => click(page, 'Apply status change'));
      await show(page, 'Planned');
      await click(page, 'Team');
      await select(page, 'Employee', f.scoped.id);
      await field(page, 'Project role', 'Web reviewer');
      await operation(page, projects + '/' + id + '/team', 'POST', () => click(page, 'Add team member'));
      await click(page, 'Milestones');
      await click(page, 'Add milestone');
      await field(page, 'Milestone name', 'Build review');
      await operation(page, projects + '/' + id + '/milestones', 'POST', () => click(page, 'Save milestone'));
      await show(page, 'Build review');
      await click(page, 'Add Task');
      await field(page, 'Task title', 'Browser implementation Task');
      await field(page, 'Task description', 'Exercise the original Task identity.');
      const created = await operation(page, tasks, 'POST', () => click(page, 'Create Task'));
      taskId = (await created.json()).data.id;
      await visit(page, origin, '/tasks?projectId=' + id, 'Tasks & Deliverables');
      await show(page, 'Browser implementation Task');
      await visit(page, origin, '/tasks/' + taskId, 'Browser implementation Task');
      await click(page, 'Work Logs and time');
      await field(page, 'Work description', 'Browser stopwatch');
      const clock = await operation(page, work + '/timers', 'POST', () => click(page, 'Start timer'));
      logId = (await clock.json()).data.id;
      await visit(page, origin, '/execution/work-logs', 'Work Logs');
      await show(page, 'Browser stopwatch');
      await responsive(page, 'work-logs');
      await new Promise(resolve => setTimeout(resolve, 1200));
      await operation(page, work + '/' + logId + '/timer', 'POST', () => click(page, 'Stop timer'));
      await show(page, 'Submit');
      await click(page, 'Submit');
      await operation(page, work + '/' + logId + '/submit', 'POST', () => click(page, 'Confirm submit'));
    }, editor);
    await withSettingsBrowser('111', async ({ page: browser, origin }) => {
      const page = browser as Page;
      await visit(page, origin, '/execution/work-logs/review', 'Work Log reviews');
      await show(page, 'Browser stopwatch');
      await click(page, 'Approve');
      await operation(page, work + '/' + logId + '/review', 'POST', () => click(page, 'Confirm approve'));
    }, reviewer);
    expect((await f.prisma.workLog.findUniqueOrThrow({ where: { id: logId! } }))).toMatchObject({
      taskId: taskId!, projectId: id!, status: 'APPROVED', reviewedById: f.scoped.id,
    });
    await withSettingsBrowser('111', async ({ page: browser, origin }) => {
      const page = browser as Page;
      await visit(page, origin, '/tasks/' + taskId, 'Browser implementation Task');
      await click(page, 'Edit');
      const progress = await page.waitForSelector('[role="dialog"] input[type="number"]');
      await progress!.click({ count: 3 });
      await progress!.type('60');
      await operation(page, tasks + '/' + taskId, 'PATCH', () => click(page, 'Save Changes', '[role="dialog"] button'));
      await visit(page, origin, '/execution/projects/' + id, title);
      await show(page, '60%');
    }, editor);
    expect((await f.api().get(projects + '/' + id!).expect(200)).body.data.progress).toBe(60);
  }, 160000);

  it('uses central Internal and Development forms with manual work and dependent milestone filters', async () => {
    const project = await f.project(), other = await f.project();
    const milestone = (await f.api().post(projects + '/' + project.id + '/milestones')
      .send({ name: 'Central Development delivery' }).expect(201)).body.data;
    const title = 'Internal browser Task ' + randomUUID().slice(0, 6);
    await withSettingsBrowser('111', async ({ page: browser, origin }) => {
      const page = browser as Page;
      await visit(page, origin, '/tasks', 'Tasks & Deliverables');
      await click(page, 'Create Task');
      await page.type('[role="dialog"] input[placeholder="e.g. Implement user permission overrides"]', title);
      await page.type('[role="dialog"] textarea', 'Internal scoped work');
      await page.$eval('[role="dialog"] input[type="date"]', (input) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '2026-11-30');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });
      const created = await operation(page, tasks, 'POST', () => click(page, 'Create Task', '[role="dialog"] button'));
      const id = (await created.json()).data.id;
      await visit(page, origin, '/tasks/' + id, title);
      await click(page, 'Work Logs and time');
      await click(page, 'Manual entry');
      await field(page, 'Work description', 'Manual effort for Internal Task');
      for (const [fieldName, offset] of [['startedAt', 10800], ['endedAt', 7200]] as const) {
        const stamp = new Date(Date.now() - offset * 1000);
        const local = new Date(stamp.getTime() - stamp.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
        await page.$eval('input[name="' + fieldName + '"]', (input, value) => { (input as HTMLInputElement).value = value; }, local);
      }
      const entry = await operation(page, work, 'POST', () => click(page, 'Save manual Work Log'));
      expect((await entry.json()).data).toMatchObject({ taskId: id, workType: 'INTERNAL', recordedSeconds: 3600 });
      await responsive(page, 'internal-task');

      await visit(page, origin, '/tasks', 'Tasks & Deliverables');
      await click(page, 'Create Task');
      await select(page, 'Work type', 'DEVELOPMENT', '[role="dialog"]');
      await select(page, 'Project', project.id, '[role="dialog"]');
      await select(page, 'Milestone', milestone.id, '[role="dialog"]');
      await select(page, 'Project', other.id, '[role="dialog"]');
      await page.waitForFunction(id => !document.querySelector('[role="dialog"] select option[value="' + CSS.escape(id) + '"]'),
        { timeout: 12000 }, milestone.id);
      await select(page, 'Project', project.id, '[role="dialog"]');
      await select(page, 'Milestone', milestone.id, '[role="dialog"]');
      await page.type('[role="dialog"] input[placeholder="e.g. Implement user permission overrides"]', 'Central Development Task');
      await page.type('[role="dialog"] textarea', 'Development work from the central form');
      const development = await operation(page, tasks, 'POST', () => click(page, 'Create Task', '[role="dialog"] button'));
      const record = (await development.json()).data;
      expect(record).toMatchObject({ workType: 'DEVELOPMENT', projectId: project.id, milestoneId: milestone.id });
      await visit(page, origin, '/execution/projects/' + project.id + '?tab=tasks', project.name);
      await show(page, 'Central Development Task');
      const link = await page.$('a[href="/tasks/' + record.id + '"]');
      expect(link).not.toBeNull();
      await visit(page, origin, '/tasks?projectId=' + project.id + '&milestoneId=' + milestone.id, 'Tasks & Deliverables');
      await show(page, 'Central Development Task');
    }, editor);
  }, 125000);

  it('issues a reviewed Change Order, renders its PDF, and records confirmation in a separate public browser', async () => {
    const source = await f.acceptance();
    const project = await f.project({ source: { type: 'ACCEPTED_QUOTATION', acceptanceId: source.id, lineKeys: ['base'] } });
    const role = await f.prisma.role.create({ data: { code: 'BWEB-' + randomUUID().slice(0, 8), name: 'Web Change Order approval' } });
    await f.prisma.userRole.create({ data: { userId: f.scoped.id, roleId: role.id } });
    const priority = (await f.prisma.quotationApprovalRule.aggregate({ _max: { priority: true } }))._max.priority ?? 0;
    await f.api().post(rules).send({ version: 0, name: 'Browser Change Order rule', active: true, priority: priority + 1,
      amount: '10', currency: 'INR', matchMode: 'AND', departmentIds: [f.departmentId], businessTypes: ['DEVELOPMENT'],
      roleIds: [role.id] }).expect(201);
    const subject = 'Browser Change Order ' + randomUUID().slice(0, 5);
    let id: string;
    await withSettingsBrowser('111', async ({ page: browser, origin }) => {
      const page = browser as Page;
      await visit(page, origin, '/execution/projects/' + project.id + '?tab=change-orders', project.name);
      await click(page, 'New Change Order', 'a');
      await show(page, 'New Change Order');
      await field(page, 'Subject', subject);
      await field(page, 'Additional requirements', 'Add automatic checks');
      await field(page, 'Additional scope', 'Add additional deployment validation');
      await click(page, 'Add item');
      await page.type('input[id$="-description"]', 'Additional tests');
      await page.type('input[id$="-rate"]', '25');
      await operation(page, projects + '/' + project.id + '/change-orders/preview', 'POST', () => click(page, 'Calculate commercial preview'));
      await show(page, 'Total 25.00');
      const created = await operation(page, projects + '/' + project.id + '/change-orders', 'POST', () => click(page, 'Save Change Order draft'));
      id = (await created.json()).data.id;
      await show(page, subject);
      await click(page, 'Submit');
      await operation(page, changes + '/' + id + '/actions', 'POST', () => click(page, 'Confirm submit'));
    }, editor);
    await withSettingsBrowser('111', async ({ page: browser, origin }) => {
      const page = browser as Page;
      await visit(page, origin, '/execution/change-orders/' + id, subject);
      await click(page, 'Approve');
      await operation(page, changes + '/' + id + '/actions', 'POST', () => click(page, 'Confirm approve'));
    }, reviewer);
    await withSettingsBrowser('111', async ({ page: browser, origin }) => {
      const page = browser as Page;
      process.env.SLASH_PUBLIC_DOCUMENT_ORIGIN = origin;
      await visit(page, origin, '/execution/change-orders/' + id, subject);
      await click(page, 'Issue');
      const release = await operation(page, changes + '/' + id + '/actions', 'POST', () => click(page, 'Confirm issue'));
      const row = (await release.json()).data;
      const doc = await operation(page, changes + '/' + id + '/revisions/' + row.revision.id + '/render', 'POST',
        () => click(page, 'Render official PDF'));
      expect((await doc.json()).data.state).toBe('READY');
      await click(page, 'Manage sharing');
      await page.waitForFunction(() => Array.from(document.querySelectorAll('label')).some(row => row.textContent?.trim() === 'accept'));
      await page.evaluate(() => Array.from(document.querySelectorAll('label')).find(row =>
        row.textContent?.trim() === 'accept')?.querySelector('input')?.click());
      const link = await operation(page, '/api/commercial-documents/' + row.document.id + '/links', 'POST',
        () => click(page, 'Create secure link'));
      const url = (await link.json()).data.url;
      const context = await page.browser().createBrowserContext();
      try {
        const customer = await context.newPage();
        const initial = customer.waitForResponse(response =>
          new URL(response.url()).pathname === '/api/public/documents/view' && response.request().method() === 'POST');
        await customer.goto(url, { waitUntil: 'domcontentloaded' });
        expect((await initial).status()).toBe(200);
        await show(customer, subject);
        expect(await customer.evaluate(() => document.querySelectorAll('nav').length)).toBe(0);
        await responsive(customer, 'public-change-order');
        await operation(customer, '/api/public/documents/change-order/selection', 'POST',
          () => click(customer, 'Review final configuration'));
        await customer.type('input[name="name"]', 'Web customer');
        for (const name of ['termsAgree', 'amountAgree', 'paymentAgree']) await customer.click('input[name="' + name + '"]');
        await operation(customer, '/api/public/documents/change-order/accept', 'POST', () => click(customer, 'Confirm and accept Change Order'));
        await show(customer, 'Change Order accepted.');
      } finally { await context.close(); }
    }, editor);
    const summary = (await f.api().get(projects + '/' + project.id + '/commercial').expect(200)).body.data;
    expect(summary.netProjectRevenue).toBe('125.00');
    expect(await f.prisma.quotationAcceptance.findUnique({ where: { id: source.id } })).toEqual(source);
  }, 180000);
});
