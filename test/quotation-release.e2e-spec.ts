import { randomUUID } from 'node:crypto';
import { item, quotationFixture, quotes, rules } from './quotation-fixture';
import { quotationPermissions as p } from '../src/modules/quotations/constants/quotation-permissions.constants';
import { previewDay } from '../src/modules/settings/documents/services/document-numbering.service';

describe('Phase 10.1 release controls', () => {
  let f: Awaited<ReturnType<typeof quotationFixture>>;
  let approvalRole: string;
  let priority: number;
  const reason = 'Confidential estimate marker ' + randomUUID();

  beforeAll(async () => {
    f = await quotationFixture();
    await f.configureNumbering();
    const role = await f.prisma.role.create({ data: {
      code: 'QTRELEASE-' + randomUUID().slice(0, 8), name: 'Independently assigned reviewer',
    } });
    approvalRole = role.id;
    const order = await f.prisma.quotationApprovalRule.aggregate({ _max: { priority: true } });
    priority = (order._max.priority ?? 0) + 1;
    await f.prisma.userRole.create({ data: { roleId: role.id, userId: f.scoped.id } });
    for (const code of [p.view, p.decide, p.history, 'clients.view', 'deals.view']) await f.grant(f.scoped.id, code, 'DEPARTMENT');
  }, 45000);
  afterAll(async () => { await f?.app.close(); });

  it('enforces the validity window and represents an overdue issued revision without an expire write', async () => {
    const yesterday = new Date(previewDay(undefined) + 'T00:00:00Z');
    yesterday.setUTCDate(yesterday.getUTCDate() - 2);
    const oldDraft = await f.createQuote({ quotationDate: yesterday.toISOString().slice(0, 10), validityDays: 1 });
    const failure = await f.action(oldDraft.id, 'issue', 1).expect(409);
    expect(failure.body.message).toMatch(/validity period has expired/i);
    const draftDetail = (await f.get(oldDraft.id).expect(200)).body.data;
    expect(draftDetail.actions).toMatchObject({ issue: false, submit: false, edit: true });

    const current = await f.createQuote({ subject: 'Overdue isolated issued ' + randomUUID() });
    await f.action(current.id, 'issue', 1).expect(200);
    const stored = await f.prisma.quotationRevision.findFirstOrThrow({ where: { quotationId: current.id } });
    await f.prisma.quotationRevision.update({ where: { id: stored.id }, data: { validUntil: yesterday } });
    const detail = (await f.get(current.id).expect(200)).body.data;
    expect(detail.revision.status).toBe('EXPIRED');
    expect(detail.issuedRevision).toBeNull();
    expect(detail.actions).toMatchObject({ cancel: false, expire: true });
    await f.action(current.id, 'cancel', 2, 1, undefined, 'Attempt after expiry').expect(409);
    const filtered = (await f.api().get(quotes).query({ search: stored.subject, status: 'EXPIRED' }).expect(200)).body.data;
    expect(filtered.items).toEqual([expect.objectContaining({ id: current.id, status: 'EXPIRED' })]);
    expect(filtered.statusCounts).toEqual({ EXPIRED: 1 });
    expect((await f.api().get(quotes).query({ search: stored.subject, status: 'ISSUED' }).expect(200)).body.data.total).toBe(0);
    const actual = await f.prisma.quotationRevision.findUniqueOrThrow({ where: { id: stored.id } });
    expect(actual.status).toBe('ISSUED');
    expect(actual.issuedSnapshot).toEqual(stored.issuedSnapshot);
  });

  it('removes stale and ineligible submissions from the queue and enforces scope and DENY', async () => {
    const props = { name: 'Release review', active: true, priority, amount: '150', currency: 'INR', matchMode: 'AND',
      departmentIds: [f.departmentId], businessTypes: ['CUSTOM'], roleIds: [approvalRole] };
    const rule = (await f.api().post(rules).send({ ...props, version: 0 }).expect(201)).body.data;
    const quote = await f.createQuote({ items: [item('release-review', { rate: '200' })] });
    const queue = async () => (await f.api(f.scoped.token).get(quotes + '/pending-approvals').expect(200)).body.data.items;
    await f.action(quote.id, 'submit', 1).expect(200);
    expect(await queue()).toEqual(expect.arrayContaining([expect.objectContaining({ id: quote.id })]));
    await f.api().patch(rules + '/' + rule.id).send({ ...props, version: 1, name: 'Updated release review' }).expect(200);
    expect(await queue()).toEqual([]);
    await f.action(quote.id, 'approve', 2, 1, f.scoped.token).expect(409);
    await f.action(quote.id, 'submit', 2).expect(200);
    await f.prisma.userRole.delete({ where: { userId_roleId: { userId: f.scoped.id, roleId: approvalRole } } });
    expect(await queue()).toEqual([]);
    await f.action(quote.id, 'approve', 3, 1, f.scoped.token).expect(409);
    await f.prisma.userRole.create({ data: { userId: f.scoped.id, roleId: approvalRole } });
    await f.grant(f.scoped.id, p.decide, 'DEPARTMENT', 'DENY');
    await f.api(f.scoped.token).get(quotes + '/pending-approvals').expect(403);
    await f.action(quote.id, 'approve', 3, 1, f.scoped.token).expect(403);
    await f.grant(f.scoped.id, p.decide, 'DEPARTMENT');
    await f.api(f.stranger.token).get(quotes + '/' + quote.id).expect(403);
    await f.api().patch(rules + '/' + rule.id).send({ ...props, version: 2, active: false }).expect(200);
    expect(await queue()).toEqual([]);
    await f.action(quote.id, 'approve', 3, 1, f.scoped.token).expect(409);
  });

  it('keeps cost entries out of scoped summaries, approval queue, historical revisions and mandatory audit events', async () => {
    const deal = await f.addDeal(f.quoteClient.id);
    const quote = await f.createQuote({ dealId: deal.id });
    await f.api().put(quotes + '/' + quote.id + '/costs').send({ version: 1, entries: [
      { description: reason, category: 'OPERATIONS', quantity: '1', unitCost: '19.39' },
    ] }).expect(200);
    const props = { version: 0, name: 'Confidentiality review', active: true, priority: priority + 1, amount: '95', currency: 'INR',
      matchMode: 'AND', departmentIds: [f.departmentId], businessTypes: ['CUSTOM'], roleIds: [approvalRole] };
    await f.api().post(rules).send(props).expect(201);
    await f.action(quote.id, 'submit', 2).expect(200);
    const only = f.scoped.token;
    const queue = (await f.api(only).get(quotes + '/pending-approvals').expect(200)).body.data;
    expect(queue.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: quote.id })]));
    expect(JSON.stringify(queue)).not.toContain(reason);
    await f.action(quote.id, 'approve', 3, 1, only).expect(200);
    await f.action(quote.id, 'issue', 4).expect(200);
    await f.action(quote.id, 'revise', 5).expect(200);
    for (const response of await Promise.all([
      f.api(only).get(quotes + '/' + quote.id).query({ revision: 1 }).expect(200),
      f.api(only).get(quotes).query({ dealId: deal.id }).expect(200),
      f.api(only).get(quotes).query({ clientId: f.quoteClient.id }).expect(200),
      f.api(only).get('/api/clients/' + f.quoteClient.id).expect(200),
      f.api(only).get('/api/deals/' + deal.id).expect(200),
    ])) {
      expect(JSON.stringify(response.body)).not.toMatch(/estimatedGrossProfit|estimatedCost|unitCost/);
      expect(JSON.stringify(response.body)).not.toContain(reason);
    }
    await f.api(only).get(quotes + '/' + quote.id + '/costs').expect(403);
    const audit = await f.prisma.auditLog.findMany({ where: { module: 'quotations', entityId: quote.id } });
    expect(audit.map(row => row.newValues)).toEqual(expect.arrayContaining([expect.objectContaining({ event: 'ESTIMATES_UPDATED' })]));
    expect(JSON.stringify(audit)).not.toContain(reason);
  });
});
