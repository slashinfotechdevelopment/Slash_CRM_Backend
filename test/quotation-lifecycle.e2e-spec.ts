import { randomUUID } from 'node:crypto';
import type { ConnectionConfig } from 'mariadb';
import { Prisma } from '../src/generated/prisma/client';
import { QuotationTransactionsService } from '../src/modules/quotations/services/quotation-transactions.service';
import { item, quotationFixture, quotes, rules } from './quotation-fixture';
import { quotationPermissions as p } from '../src/modules/quotations/constants/quotation-permissions.constants';
import { previewDay } from '../src/modules/settings/documents/services/document-numbering.service';

const { testTarget } = require('./e2e/database.cjs') as {
  testTarget(url: string | undefined, kind: 'legacy'): ConnectionConfig & { database: string };
};

describe('quotation approval, issuance and revisions against isolated MySQL', () => {
  let f: Awaited<ReturnType<typeof quotationFixture>>;
  let approverRole: string;
  let priority: number;
  const numbers = (id: string) => f.prisma.organizationDocumentNumber.count({
    where: { documentType: 'QUOTATION', issuanceKey: 'quotation-' + id },
  });
  const detail = async (id: string) => (await f.get(id).expect(200)).body.data;
  const createRule = async (patch: Record<string, unknown>) => (await f.api().post(rules).send({
    name: 'Isolated approval', active: true, priority, version: 0, amount: '150', currency: 'INR', discount: null,
    matchMode: 'AND', departmentIds: [f.departmentId], businessTypes: ['CUSTOM'], roleIds: [approverRole], ...patch,
  }).expect(201)).body.data;

  beforeAll(async () => {
    f = await quotationFixture();
    const existing = await f.prisma.quotationApprovalRule.aggregate({ _max: { priority: true } });
    priority = (existing._max.priority ?? 0) + 10;
    approverRole = (await f.prisma.role.create({ data: { code: 'QT-APP-' + randomUUID().slice(0, 8),
      name: 'Phase 10.1 isolated approver' } })).id;
  }, 45000);
  afterAll(async () => { await f?.app.close(); });

  it('blocks a matching rule without an independent approver, selects priority and enforces scope and rejection reason', async () => {
    const high = await createRule({ name: 'Higher priority', priority });
    await createRule({ name: 'Lower priority', priority: priority + 1, amount: '120' });
    const quote = await f.createQuote({ items: [item('scope', { rate: '220' })] });
    await f.action(quote.id, 'issue', 1).expect(409);
    await f.action(quote.id, 'submit', 1).expect(409);
    await f.prisma.userRole.createMany({ data: [
      { userId: f.scoped.id, roleId: approverRole }, { userId: f.manager.id, roleId: approverRole },
    ] });
    await f.grant(f.scoped.id, p.decide, 'DEPARTMENT');
    await f.grant(f.scoped.id, p.view, 'DEPARTMENT');
    await f.action(quote.id, 'submit', 1).expect(200);
    const pending = (await f.api(f.scoped.token).get(quotes + '/pending-approvals').expect(200)).body.data;
    expect(pending.items.find((row: { id: string }) => row.id === quote.id).matchedRule).toBe('Higher priority');
    expect((await detail(quote.id)).approval.rule.id).toBe(high.id);
    await f.action(quote.id, 'approve', 2).expect(403);
    await f.action(quote.id, 'reject', 2, 1, f.scoped.token).expect(400);
    await f.action(quote.id, 'reject', 2, 1, f.scoped.token, 'Revise the scope.').expect(200);
    expect((await detail(quote.id)).revision.status).toBe('APPROVAL_REJECTED');
    expect(await numbers(quote.id)).toBe(0);
  });

  it('invalidates approval when selected options, terms or rule versions change and records the evaluated snapshot', async () => {
    const quote = await f.createQuote({ items: [item('base', { rate: '220' }), item('optional', { selected: false, optional: true })] });
    await f.action(quote.id, 'submit', 1).expect(200);
    await f.action(quote.id, 'approve', 2, 1, f.scoped.token).expect(200);
    const approved = await detail(quote.id);
    expect(approved.approvalHistory[0]).toMatchObject({ action: 'APPROVED', snapshot: { input: { grandTotal: '220.00' }, selection: [] } });
    await f.api().patch(quotes + '/' + quote.id).send({ version: 3, customerReference: 'Updated commercial reference',
      items: [item('base', { rate: '220' }), item('optional', { selected: true, optional: true })],
    }).expect(200);
    await f.action(quote.id, 'issue', 4).expect(409);
    await f.action(quote.id, 'submit', 4).expect(200);
    await f.action(quote.id, 'approve', 5, 1, f.scoped.token).expect(200);
    const confirmed = await detail(quote.id);
    expect(confirmed.approvalHistory[0]).toMatchObject({ snapshot: { input: { grandTotal: '320.00' }, selection: ['optional'] } });
    const rule = await f.prisma.quotationApprovalRule.findUniqueOrThrow({ where: { priority } });
    await f.api().patch(rules + '/' + rule.id).send({
      version: rule.version, name: 'Updated rule', active: true, priority: rule.priority,
      amount: '150', currency: 'INR', matchMode: 'AND', departmentIds: [f.departmentId],
      businessTypes: ['CUSTOM'], roleIds: [approverRole],
    }).expect(200);
    await f.action(quote.id, 'issue', 6).expect(409);
    expect(await numbers(quote.id)).toBe(0);
    await f.action(quote.id, 'submit', 6).expect(200);
    await f.action(quote.id, 'approve', 7, 1, f.scoped.token).expect(200);
    await f.grant(f.scoped.id, p.decide, 'ALL', 'DENY');
    await f.action(quote.id, 'issue', 8).expect(409);
    await f.grant(f.scoped.id, p.decide, 'DEPARTMENT');
  });

  it('issues an approved configuration and preserves its approval as a separate filter after issuance', async () => {
    const quote = await f.createQuote({ items: [item('approved', { rate: '220' })] });
    await f.configureNumbering();
    await f.action(quote.id, 'submit', 1).expect(200);
    await f.action(quote.id, 'approve', 2, 1, f.scoped.token).expect(200);
    const issued = (await f.action(quote.id, 'issue', 3).expect(200)).body.data;
    expect(issued).toMatchObject({ status: 'ISSUED', revisionLabel: 'R01' });
    expect(await numbers(quote.id)).toBe(1);
    const result = (await f.api().get(quotes).query({ status: 'ISSUED', approvalStatus: 'APPROVED', clientId: f.quoteClient.id }).expect(200)).body.data;
    expect(result.items.map((row: { id: string }) => row.id)).toEqual([quote.id]);
  });

  it('rolls back numbering when mandatory issuance audit fails, then issues idempotently under concurrency', async () => {
    const quote = await f.createQuote();
    await f.configureNumbering();
    const target = testTarget(process.env.SLASH_E2E_DATABASE_URL, 'legacy');
    expect(target.database).toMatch(/^slash_legacy_test_phase101_upgrade_[a-f0-9]{10}$/);
    const transactions = f.app.get(QuotationTransactionsService);
    const write = transactions.write.bind(transactions);
    const rejectAudit = jest.fn().mockRejectedValue(new Prisma.PrismaClientKnownRequestError(
      'Isolated quotation audit rollback', { code: 'P2039', clientVersion: Prisma.prismaVersion.client },
    ));
    const fault = jest.spyOn(transactions, 'write').mockImplementationOnce((operation) => write(async (tx) => {
      const auditLog = { create: rejectAudit };
      const transaction = new Proxy(tx, {
        get(target, property, receiver) {
          return property === 'auditLog' ? auditLog : Reflect.get(target, property, receiver);
        },
      });
      return operation(transaction);
    }));
    try {
      const failure = await f.action(quote.id, 'issue', 1).expect(400);
      expect(failure.body.message).toBe('A database validation error occurred while processing this request.');
      expect(rejectAudit).toHaveBeenCalledTimes(1);
      expect(rejectAudit).toHaveBeenCalledWith({ data: expect.objectContaining({
        module: 'quotations', newValues: expect.objectContaining({ event: 'ISSUED' }),
      }) });
      expect(await f.prisma.quotationActivity.count({ where: { revision: { quotationId: quote.id }, action: 'ISSUED' } })).toBe(0);
      expect(await numbers(quote.id)).toBe(0);
      expect((await detail(quote.id)).revision.status).toBe('DRAFT');
    } finally {
      fault.mockRestore();
    }
    const [first, second] = await Promise.all([f.action(quote.id, 'issue', 1), f.action(quote.id, 'issue', 1)]);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(first.body.data.number).toBe(second.body.data.number);
    expect(first.body.data.revisionLabel).toBe('R01');
    expect([first.body.data, second.body.data].filter(response => response.idempotent)).toHaveLength(1);
    expect(await numbers(quote.id)).toBe(1);
    const original = await detail(quote.id);
    expect(original.revision.issuedSnapshot).toMatchObject({ number: first.body.data.number, revisionLabel: 'R01' });
    await f.api().patch(quotes + '/' + quote.id).send({ version: 2, subject: 'Illegal rewrite' }).expect(409);
    const next = (await f.action(quote.id, 'revise', 2).expect(200)).body.data;
    expect(next).toMatchObject({ revision: 2, status: 'DRAFT', number: first.body.data.number });
    expect((await detail(quote.id)).issuedRevision.revision).toBe(1);
    await f.api().patch(quotes + '/' + quote.id).send({ version: 1, subject: 'New revision' }).expect(200);
    const replacement = (await f.action(quote.id, 'issue', 2, 2).expect(200)).body.data;
    const history = (await f.api().get(quotes + '/' + quote.id).query({ revision: 1 }).expect(200)).body.data.revision;
    expect(replacement).toMatchObject({ number: first.body.data.number, revisionLabel: 'R02' });
    expect(history.status).toBe('SUPERSEDED');
    expect(history.issuedSnapshot).toEqual(original.revision.issuedSnapshot);
    expect(await numbers(quote.id)).toBe(1);
  });

  it('uses explicit cancellation and expiration with preserved snapshots and reasons', async () => {
    await f.configureNumbering();
    const draft = await f.createQuote();
    await f.action(draft.id, 'cancel', 1).expect(400);
    await f.action(draft.id, 'cancel', 1, 1, undefined, 'Customer withdrew the request.').expect(200);
    const cancelled = await detail(draft.id);
    expect(cancelled.revision.status).toBe('CANCELLED');
    expect(cancelled.activity[0].reason).toBe('Customer withdrew the request.');
    const quote = await f.createQuote();
    await f.action(quote.id, 'issue', 1).expect(200);
    await f.action(quote.id, 'expire', 2).expect(409);
    const issued = await f.prisma.quotationRevision.findFirstOrThrow({ where: { quotationId: quote.id } });
    const past = new Date(previewDay(undefined) + 'T00:00:00Z');
    past.setUTCDate(past.getUTCDate() - 1);
    // Set the test row's validity to simulate crossing its previously configured validity date.
    await f.prisma.quotationRevision.update({ where: { id: issued.id }, data: { validUntil: past } });
    await f.action(quote.id, 'expire', 2).expect(200);
    const expired = await detail(quote.id);
    expect(expired.revision.status).toBe('EXPIRED');
    expect(expired.revision.issuedSnapshot).toEqual(issued.issuedSnapshot);
  });
});
