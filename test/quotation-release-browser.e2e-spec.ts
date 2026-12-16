import { randomUUID } from 'node:crypto';
import { item, quotationFixture, rules } from './quotation-fixture';
import { quotationPermissions as p } from '../src/modules/quotations/constants/quotation-permissions.constants';
import { withSettingsBrowser } from './e2e/settings-browser-fixture';

describe('Phase 10.1 browser approval and issuance', () => {
  it('uses separately authenticated employees to submit, approve, issue and replace a revision', async () => {
    const f = await quotationFixture();
    try {
      await f.configureNumbering();
      const [{ userCode: preparer }, { userCode: approver }] = await Promise.all([
        f.prisma.user.findUniqueOrThrow({ where: { id: f.manager.id }, select: { userCode: true } }),
        f.prisma.user.findUniqueOrThrow({ where: { id: f.scoped.id }, select: { userCode: true } }),
      ]);
      expect(preparer).not.toBe(approver);
      const role = await f.prisma.role.create({ data: { code: 'QTWEB-' + randomUUID().slice(0, 8), name: 'Browser review role' } });
      await f.prisma.userRole.create({ data: { roleId: role.id, userId: f.scoped.id } });
      for (const code of [p.view, p.decide]) await f.grant(f.scoped.id, code, 'DEPARTMENT');
      const priority = (await f.prisma.quotationApprovalRule.aggregate({ _max: { priority: true } }))._max.priority ?? 0;
      const configured = (await f.api().post(rules).send({ version: 0, name: 'Browser independent review', active: true,
        priority: priority + 1, amount: '150', currency: 'INR', matchMode: 'AND', businessTypes: ['CUSTOM'],
        departmentIds: [f.departmentId], roleIds: [role.id],
      }).expect(201)).body.data;
      const subject = 'Isolated browser release workflow ' + randomUUID().slice(0, 8);
      const quote = await f.createQuote({ subject, items: [item('Browser work', { key: 'browser-work', rate: '220' })] });
      const route = '/quotations/' + quote.id;
      await withSettingsBrowser('101', async ({ page, origin }) => {
        const go = async () => {
          await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
          await page.waitForFunction((name: string) => [...document.querySelectorAll('h1')].some(row => row.textContent === name), {}, subject);
        };
        await go();
        await clickAction(page, quote.id, 'Submit for approval', 'submit');
        await withSettingsBrowser('101', async ({ page: approvalPage, origin: approvalOrigin }) => {
          await approvalPage.goto(approvalOrigin + '/quotations/pending-approvals', { waitUntil: 'domcontentloaded' });
          await approvalPage.waitForSelector('a[href="' + route + '"]', { timeout: 15000 });
          await approvalPage.click('a[href="' + route + '"]');
          await clickAction(approvalPage, quote.id, 'Approve quotation', 'approve');
        }, approver);
        await go();
        const first = await clickAction(page, quote.id, 'Issue quotation', 'issue');
        expect(first.body.data).toMatchObject({ revision: 1, revisionLabel: 'R01', status: 'ISSUED' });
        await clickAction(page, quote.id, 'Create draft revision', 'revise');
        await page.waitForFunction(() => location.pathname.endsWith('/edit'));
        expect(await f.prisma.quotationRevision.count({ where: { quotationId: quote.id, status: 'ISSUED', revision: 1 } })).toBe(1);
        await f.prisma.quotationApprovalRule.update({ where: { id: configured.id }, data: { active: false, version: { increment: 1 } } });
        await go();
        const next = await clickAction(page, quote.id, 'Issue quotation', 'issue');
        expect(next.body.data).toMatchObject({ revision: 2, revisionLabel: 'R02', status: 'ISSUED', number: first.body.data.number });
      }, preparer);
      const revisions = await f.prisma.quotationRevision.findMany({ where: { quotationId: quote.id }, orderBy: { revision: 'asc' } });
      expect(revisions.map(x => x.status)).toEqual(['SUPERSEDED', 'ISSUED']);
      expect(await f.prisma.organizationDocumentNumber.count({ where: { issuanceKey: 'quotation-' + quote.id } })).toBe(1);
      const decision = await f.prisma.quotationApproval.findFirstOrThrow({ where: { revisionId: revisions[0].id, action: 'APPROVED' } });
      expect(decision.actorId).toBe(f.scoped.id);
    } finally {
      await f.app.close();
    }
  }, 140000);
});

type WorkflowPage = {
  click(selector: string): Promise<void>;
  waitForFunction(fn: (name: string) => unknown, options: { timeout: number }, label: string): Promise<{
    asElement(): { click(): Promise<void> } | null;
  }>;
  waitForResponse(fn: (response: { url(): string; status(): number; request(): { method(): string } }) => boolean,
    options: { timeout: number }): Promise<{ status(): number; json(): Promise<{ data: Record<string, unknown> }> }>;
};

async function clickAction(page: WorkflowPage, id: string, text: string, action: string) {
  const button = await page.waitForFunction(name => [...document.querySelectorAll('button')]
    .find(row => row.textContent?.trim() === name && !row.disabled), { timeout: 15000 }, text);
  await button.asElement()?.click();
  const done = page.waitForResponse(response => response.request().method() === 'POST' &&
    response.url().endsWith('/api/quotations/' + id + '/actions/' + action), { timeout: 15000 });
  await page.click('[role="dialog"] button[type="submit"]');
  const response = await done;
  expect(response.status()).toBe(200);
  return { body: await response.json() };
}
