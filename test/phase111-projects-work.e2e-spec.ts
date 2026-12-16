import { randomUUID } from 'node:crypto';
import { executionPermissions as p } from '../src/modules/projects/constants/execution-permissions.constants';
import { previewDay } from '../src/modules/settings/documents/services/document-numbering.service';
import { deals } from './deal-fixture';
import { executionFixture, projects, tasks, work } from './execution-fixture';

describe('Phase 11.1 project allocation and shared Task work', () => {
  let f: Awaited<ReturnType<typeof executionFixture>>;
  beforeAll(async () => { f = await executionFixture(); }, 55000);
  afterAll(async () => { await f?.app.close(); });

  it('allocates immutable accepted lines once and preserves agreement-level payment terms', async () => {
    const acceptance = await f.acceptance();
    const source = (lineKeys: string[]) => ({ type: 'ACCEPTED_QUOTATION', acceptanceId: acceptance.id, lineKeys });
    await f.api().post(projects).send(f.projectInput({ source: source(['off']) })).expect(400);
    const races = await Promise.all([1, 2].map(() => f.api().post(projects).send(f.projectInput({ source: source(['base']) }))));
    expect(races.map(row => row.status).sort()).toEqual([201, 409]);
    const a = races.find(row => row.status === 201)!.body.data;
    const b = await f.project({ source: source(['addon']) });
    const url = projects + '/' + a.id;
    const read = (await f.api().get(url + '/commercial').expect(200)).body.data;
    expect(read).toMatchObject({ netProjectRevenue: '100.00', agreementAllocation: { total: '142.00', unallocated: '0.00' } });
    expect(read.allocations).toHaveLength(1);
    expect(b.id).not.toBe(a.id);
    await f.api(f.stranger.token).get(url).expect(403);
    await f.grant(f.scoped.id, p.view, 'DEPARTMENT', 'DENY');
    await f.api(f.scoped.token).get(url).expect(403);
    await f.grant(f.scoped.id, p.view, 'DEPARTMENT');
    await f.apply(a.id, 1, 'CANCELLED', 'Isolated cancellation').expect(201);
    expect(await f.prisma.projectAllocation.count({ where: { acceptanceId: acceptance.id } })).toBe(2);
    expect(await f.prisma.quotationAcceptance.findUnique({ where: { id: acceptance.id } })).toEqual(acceptance);
  }, 90000);

  it('accepts a confirmed Development Deal and allocates its commercial value at most once', async () => {
    const deal = await f.addDeal(f.quoteClient.id);
    const source = (claimRevenue: boolean) => ({ type: 'DEAL', dealId: deal.id, claimRevenue });
    await f.api().post(projects).send(f.projectInput({ source: source(true) })).expect(400);
    await f.api().post(deals + '/' + deal.id + '/confirm').expect(200);
    const primary = await f.project({ source: source(true) });
    const second = await f.project({ source: source(false) });
    await f.api().post(projects).send(f.projectInput({ source: source(true) })).expect(409);
    expect((await f.api().get(projects + '/' + second.id + '/commercial').expect(200)).body.data.netProjectRevenue).toBe('0.00');
    expect((await f.api().get(projects + '/' + primary.id + '/commercial').expect(200)).body.data.netProjectRevenue).toBe('350.50');
    expect(await f.prisma.projectAllocation.count({ where: { dealRevenueId: deal.id } })).toBe(1);
  });

  it('allocates one number on planning and rejects invalid contextual Task relationships', async () => {
    const a = await f.project(), b = await f.project();
    expect(a.number).toBeNull();
    const planned = (await f.apply(a.id, 1, 'PLANNED').expect(201)).body.data;
    const replay = (await f.apply(a.id, 1, 'PLANNED').expect(201)).body.data;
    expect(replay).toEqual(planned);
    expect(planned.number).toMatch(/^P111\//);
    await f.apply(a.id, 2, 'IN_PROGRESS').expect(201);
    const milestone = (await f.api().post(projects + '/' + a.id + '/milestones').send({ name: 'Execution' }).expect(201)).body.data;
    await f.api().post(tasks).send({ title: 'Invalid relationship', description: 'Incorrect milestone',
      workType: 'DEVELOPMENT', projectId: b.id, milestoneId: milestone.id, startDate: previewDay(undefined) }).expect(400);
    const row = await f.task({ workType: 'DEVELOPMENT', projectId: a.id, milestoneId: milestone.id, estimatedHours: 2 });
    const query = (await f.api().get(tasks).query({ projectId: a.id, milestoneId: milestone.id, workType: 'DEVELOPMENT' })
      .expect(200)).body;
    const entries = query.data?.items ?? query.data;
    expect(entries.map((task: { id: string }) => task.id)).toEqual([row.id]);
    expect((await f.api().get(tasks + '/' + row.id).expect(200)).body.data.execution.project.id).toBe(a.id);
    await f.api().post(projects + '/' + a.id + '/dependencies').send({ requiresId: b.id }).expect(409);
    await f.api().post(projects + '/' + b.id + '/dependencies').send({ requiresId: a.id }).expect(201);
    await f.api().post(projects + '/' + b.id + '/dependencies').send({ requiresId: b.id }).expect(409);
  });

  it('validates lifecycle gates, writes manual progress explicitly, and preserves deliverable decisions', async () => {
    const project = await f.project({ progressMethod: 'MANUAL' });
    const url = projects + '/' + project.id;
    await f.apply(project.id, 1, 'IN_PROGRESS').expect(409);
    const set = (await f.api().post(url + '/progress').send({ version: 1, progress: 100, reason: 'Measured progress' }).expect(201)).body.data;
    expect((await f.api().get(url).expect(200)).body.data).toMatchObject({ progress: 100, status: 'DRAFT' });
    const planning = (await f.apply(project.id, set.version, 'PLANNED').expect(201)).body.data;
    const running = (await f.apply(project.id, planning.version, 'IN_PROGRESS').expect(201)).body.data;
    await f.apply(project.id, running.version, 'ON_HOLD').expect(409);
    const occurrence = (await f.api().post(url + '/deliverables').send({ title: 'Verification records' }).expect(201)).body.data;
    await f.api().post(url + '/deliverables/' + occurrence.id + '/submit').send({ version: occurrence.version,
      evidence: 'Textual verification evidence; no file was uploaded.' }).expect(201);
    const reviewing = (await f.apply(project.id, running.version, 'IN_REVIEW').expect(201)).body.data;
    await f.apply(project.id, reviewing.version, 'COMPLETED').expect(409);
    await f.api().post(url + '/deliverables/' + occurrence.id + '/review').send({ version: 2, status: 'APPROVED' }).expect(409);
    await f.grant(f.scoped.id, p.reviewDeliverables, 'DEPARTMENT');
    await f.api(f.scoped.token).post(url + '/deliverables/' + occurrence.id + '/review')
      .send({ version: 2, status: 'APPROVED' }).expect(201);
    await f.apply(project.id, reviewing.version, 'COMPLETED').expect(201);
    expect((await f.api().get(url).expect(200)).body.data.deliverables[0]).toMatchObject({ status: 'APPROVED',
      revisions: [{ revision: 1, status: 'APPROVED', reviewedById: f.scoped.id }] });
  });

  it('serializes starts, supports pause/resume across contexts, and keeps approved cost snapshots confined', async () => {
    const a = await f.project();
    const row = await f.task({ workType: 'DEVELOPMENT', projectId: a.id });
    const timer = { taskId: row.id, description: 'Persistent timer', operationKey: randomUUID() };
    const first = (await f.api().post(work + '/timers').send(timer).expect(201)).body.data;
    const repeated = (await f.api().post(work + '/timers').send(timer).expect(201)).body.data;
    expect(repeated.id).toBe(first.id);
    await f.api().post(work + '/timers').send({ workType: 'INTERNAL', description: 'Concurrent', operationKey: randomUUID() }).expect(409);
    const paused = (await f.api().post(work + '/' + first.id + '/timer').send({ version: first.version, action: 'PAUSE' }).expect(201)).body.data;
    const second = (await f.api().post(work + '/timers').send({ workType: 'INTERNAL', description: 'Independent draft',
      operationKey: randomUUID() }).expect(201)).body.data;
    await f.api().post(work + '/' + first.id + '/timer').send({ version: paused.version, action: 'RESUME' }).expect(409);
    await f.api().post(work + '/' + second.id + '/timer').send({ version: second.version, action: 'STOP' }).expect(201);
    const back = (await f.api().post(work + '/' + first.id + '/timer').send({ version: paused.version, action: 'RESUME' }).expect(201)).body.data;
    await f.api().post(work + '/' + first.id + '/timer').send({ version: back.version, action: 'STOP' }).expect(201);
    expect(await f.prisma.workInterval.count({ where: { workLogId: first.id } })).toBe(2);

    const now = Date.now();
    const startedAt = new Date(now - 120 * 60000).toISOString(), endedAt = new Date(now - 60 * 60000).toISOString();
    const manual = { taskId: row.id, description: 'Recorded implementation', startedAt, endedAt };
    const log = (await f.api().post(work).send(manual).expect(201)).body.data;
    await f.api().post(work).send(manual).expect(409);
    await f.api().patch(tasks + '/' + row.id).send({ workType: 'INTERNAL' }).expect(409);
    await f.api().post(work + '/cost-rates').send({ employeeId: f.manager.id, departmentId: f.departmentId, currency: 'INR',
      amount: '200.00', effectiveOn: '2020-01-01' }).expect(201);
    const submitted = (await f.api().post(work + '/' + log.id + '/submit').send({ version: log.version }).expect(201)).body.data;
    const review = work + '/' + log.id + '/review', approval = { version: submitted.version, status: 'APPROVED' };
    await f.api().post(review).send(approval).expect(403);
    await f.api(f.scoped.token).post(review).send(approval).expect(201);
    const result = (await f.api().get(work).query({ taskId: row.id, status: 'APPROVED' }).expect(200)).body.data;
    expect(result.total).toBe(1);
    expect(JSON.stringify(result)).not.toMatch(/costSnapshot|hourlyRate|rateId/);
    expect((await f.api().get(projects + '/' + a.id + '/costing').expect(200)).body.data).toMatchObject({
      knownLabor: '200.00', profit: '50.00', unknownCosts: 0,
    });
  }, 45000);

  it('keeps planning costs and expense attachments private and omits margin when revenue is zero', async () => {
    const row = await f.project({ source: { type: 'DIRECT', clientId: f.quoteClient.id,
      terms: { currency: 'INR', net: '0', tax: '0', scope: 'Internal fixture cost', terms: 'No charge' } } });
    const url = projects + '/' + row.id;
    await f.api().patch(url + '/costing').send({ version: row.version, amount: '135', reason: 'Planning only' }).expect(200);
    const expense = (await f.api().post(url + '/expenses').send({ description: 'Third-party resource', category: 'SERVICES',
      amount: '40', spentOn: previewDay(undefined) }).expect(201)).body.data;
    f.setScannerEnabled(false);
    try {
      await f.api().post(url + '/documents/expenses/' + expense.id)
        .attach('file', Buffer.from('%PDF-1.4 fixture'), { filename: 'fixture.pdf', contentType: 'application/pdf' }).expect(503);
    } finally {
      f.setScannerEnabled(true);
    }
    expect(await f.prisma.projectDocument.count({ where: { expenseId: expense.id } })).toBe(0);
    const sample = Buffer.from('%PDF-1.4\nExpense document test fixture\n%%EOF\n');
    const document = (await f.api().post(url + '/documents/expenses/' + expense.id)
      .attach('file', sample, { filename: 'receipt.pdf', contentType: 'application/pdf' }).expect(201)).body.data;
    const projectDocuments = (await f.api().get(url + '/documents').expect(200)).body.data;
    expect(projectDocuments).toEqual([]);
    expect((await f.api().get(url + '/documents/' + document.id).expect(200)).body).toEqual(sample);
    const costs = (await f.api().get(url + '/costing').expect(200)).body.data;
    expect(costs).toMatchObject({ plannedCost: '135.00', revenue: '0.00', knownCosts: '40.00', marginPercent: null, profit: '-40.00' });
    expect((await f.api().get(url).expect(200)).body.data).not.toHaveProperty('plannedCost');
    await f.api(f.scoped.token).get(url + '/documents/' + document.id).expect(403);
    await f.grant(f.scoped.id, p.costing, 'DEPARTMENT');
    await f.api(f.scoped.token).get(url + '/documents/' + document.id).expect(200);
    const limited = (await f.api(f.scoped.token).get(url + '/costing').expect(200)).body.data;
    expect(limited).not.toHaveProperty('revenue');
    expect(limited).toMatchObject({ profit: null, marginPercent: null });
  });
});
