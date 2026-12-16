import { randomUUID } from 'node:crypto';
import type { Page } from 'puppeteer-core';
import { withSettingsBrowser } from './e2e/settings-browser-fixture';
import { click, field, operation, responsive, select, show, visit } from './execution-browser-helpers';
import { tasks, work } from './execution-fixture';
import { batchRoute, batches, relativeDay, trainingFixture } from './phase112-fixture';

async function value(page: Page, name: string, data: string) {
  const selector = 'input[name="' + name + '"]';
  await page.waitForSelector(selector, { visible: true });
  await page.$eval(selector, (input, text) => {
    (input as HTMLInputElement).value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, data);
}

async function readId(response: Awaited<ReturnType<typeof operation>>) {
  return (await response.json()).data.id as string;
}

describe('Phase 11.2 isolated browser workflows', () => {
  let f: Awaited<ReturnType<typeof trainingFixture>>, editor: string, reviewer: string;
  beforeAll(async () => {
    f = await trainingFixture();
    const role = await f.prisma.role.upsert({ where: { code: 'PROJECT_MANAGER' }, update: {},
      create: { code: 'PROJECT_MANAGER', name: 'Isolated Project Manager' }, select: { id: true } });
    await f.prisma.userRole.create({ data: { userId: f.manager.id, roleId: role.id } });
    [editor, reviewer] = await Promise.all([f.manager.id, f.scoped.id].map(async id =>
      (await f.prisma.user.findUniqueOrThrow({ where: { id }, select: { userCode: true } })).userCode));
  }, 55000);
  afterAll(async () => { await f?.app.close(); });

  it('creates a course batch and takes a participant from enrollment through completion', async () => {
    const title = 'Course Browser ' + randomUUID().slice(0, 6);
    await withSettingsBrowser('112', async ({ page: browser, origin }) => {
      const page = browser as Page;
      await visit(page, origin, '/execution/courses', 'Courses');
      await responsive(page, 'course-list');
      await click(page, 'New batch', 'a');
      await show(page, 'New course batch');
      await field(page, 'Batch name', title);
      await select(page, 'Offering', f.course.id);
      await select(page, 'Plan', f.coursePlan.id);
      await select(page, 'Department', f.departmentId);
      await select(page, 'Coordinator', f.manager.id);
      await select(page, 'Attendance basis', 'DAILY');
      await value(page, 'plannedStart', relativeDay(-10));
      await value(page, 'plannedEnd', relativeDay(-1));
      const id = await readId(await operation(page, batches, 'POST', () => click(page, 'Create batch')));
      await show(page, title);
      const route = batchRoute(id);
      for (const status of ['PLANNED', 'ACTIVE']) {
        await click(page, 'Change batch status');
        await select(page, 'New batch status', status);
        await field(page, 'Transition reason', 'Browser lifecycle');
        await operation(page, route + '/lifecycle', 'POST', () => click(page, 'Save batch status'));
        await show(page, status === 'PLANNED' ? 'Planned' : 'Active');
      }
      await click(page, 'Enrollments');
      await click(page, 'Enroll participant');
      await click(page, 'New participant profile');
      await field(page, 'Participant name', 'Course Browser Participant');
      const personId = await readId(await operation(page, route + '/participants', 'POST', () => click(page, 'Save participant')));
      await select(page, 'Participant', personId);
      await page.type('[aria-label="Find paying client"]', f.quoteClient.displayName);
      await select(page, 'Paying Client', f.quoteClient.id);
      await field(page, 'Commercial terms', 'Direct course terms agreed');
      await operation(page, route + '/enrollments', 'POST', () => click(page, 'Save enrollment'));
      const placement = await f.prisma.trainingPlacement.findFirstOrThrow({ where: { batchId: id, participantId: personId } });
      await click(page, 'Attendance');
      await click(page, 'Mark attendance');
      await page.evaluate(date => {
        const input = [...document.querySelectorAll('label')].find(x => x.firstChild?.textContent?.trim() === 'Attendance day')?.querySelector('input');
        if (!input) throw new Error('Attendance date is missing.');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, date);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }, relativeDay(-2));
      await select(page, 'Attendance status for Course Browser Participant', 'PRESENT');
      await operation(page, route + '/attendance', 'POST', () => click(page, 'Save attendance'));
      await show(page, '100.0%');
      await click(page, 'Progress');
      await show(page, 'Current requirements met');
      await responsive(page, 'course-progress');
      await click(page, 'Enrollments');
      await click(page, 'Enrollment details');
      await value(page, 'date', relativeDay(-1));
      await operation(page, route + '/enrollments/' + placement.id + '/complete', 'POST', () => click(page, 'Record completion'));
      await show(page, 'Passed');
      expect((await f.prisma.trainingEnrollment.findUniqueOrThrow({ where: { id: placement.enrollmentId } })).certificateEligible).toBe(true);
    }, editor);
  }, 155000);

  it('records an internship enrollment and approves a private stipend obligation', async () => {
    const batch = await f.createBatch({ name: 'Internship Browser ' + randomUUID().slice(0, 6), kind: 'INTERNSHIP',
      offeringId: f.internship.id, planId: f.stipend.id, plannedEnd: relativeDay(-1) });
    const person = await f.profile(batch.id, 'Intern Browser Participant');
    await withSettingsBrowser('112', async ({ page: browser, origin }) => {
      const page = browser as Page, route = batchRoute(batch.id);
      await visit(page, origin, '/execution/internships/' + batch.id, batch.name);
      await click(page, 'Enrollments');
      await click(page, 'Enroll participant');
      await select(page, 'Participant', person.id);
      await page.type('[aria-label="Find paying client"]', f.quoteClient.displayName);
      await select(page, 'Paying Client', f.quoteClient.id);
      await field(page, 'Commercial terms', 'Stipend internship agreement');
      await field(page, 'Agreed stipend amount', '500');
      await select(page, 'Stipend frequency', 'WEEKLY');
      await field(page, 'Agreed eligibility conditions', 'Completion of mentor review');
      const row = (await (await operation(page, route + '/enrollments', 'POST', () => click(page, 'Save enrollment'))).json()).data;
      expect(row.placementId).toBeTruthy();
      await show(page, 'Current placement');
      await click(page, 'Stipends');
      await show(page, 'Private stipend obligations');
      await select(page, 'Intern enrollment', row.placementId);
      const enrollment = route + '/enrollments/' + row.placementId;
      await field(page, 'Eligibility reason', 'Eligible on mentor review');
      await operation(page, enrollment + '/stipend-policy', 'POST', () => click(page, 'Approve eligibility policy'));
      const id = await readId(await operation(page, enrollment + '/stipends', 'POST', () => click(page, 'Calculate obligation')));
      await click(page, 'Review obligation');
      await field(page, 'Decision reason', 'Approved eligible period');
      await operation(page, enrollment + '/stipends/' + id, 'POST', () => click(page, 'Save obligation decision'));
      await show(page, 'Approved');
      await responsive(page, 'internship-stipend');
    }, editor);
    await withSettingsBrowser('112', async ({ page: browser, origin }) => {
      const page = browser as Page;
      await visit(page, origin, '/execution/internships/' + batch.id, batch.name);
      expect(await page.evaluate(() => ![...document.querySelectorAll('nav button')].some(row => row.textContent === 'Stipends'))).toBe(true);
    }, reviewer);
  }, 155000);

  it('uses the centralized Task and shared Work Log timer from a batch', async () => {
    const batch = await f.createBatch({ name: 'Task Browser ' + randomUUID().slice(0, 6) });
    await withSettingsBrowser('112', async ({ page: browser, origin }) => {
      const page = browser as Page;
      await visit(page, origin, '/execution/courses/' + batch.id, batch.name);
      await click(page, 'Tasks');
      await click(page, 'New batch Task');
      await field(page, 'Task title', 'Browser Training Task');
      await field(page, 'Task description', 'Centralized execution identity');
      const taskId = await readId(await operation(page, tasks, 'POST', () => click(page, 'Create Task')));
      await visit(page, origin, '/tasks?batchId=' + batch.id + '&workType=COURSE', 'Tasks & Deliverables');
      await show(page, 'Browser Training Task');
      await visit(page, origin, '/tasks/' + taskId, 'Browser Training Task');
      await click(page, 'Work Logs and time');
      await field(page, 'Work description', 'Browser training stopwatch');
      const logId = await readId(await operation(page, work + '/timers', 'POST', () => click(page, 'Start timer')));
      await visit(page, origin, '/execution/courses/' + batch.id + '?tab=work-logs', batch.name);
      await show(page, 'Browser training stopwatch');
      await responsive(page, 'training-work-logs');
      await operation(page, work + '/' + logId + '/timer', 'POST', () => click(page, 'Stop timer'));
      const log = await f.prisma.workLog.findUniqueOrThrow({ where: { id: logId } });
      expect(log).toMatchObject({ taskId, batchId: batch.id, timerState: 'STOPPED' });
    }, editor);
  }, 155000);
});
