import { randomUUID } from 'node:crypto';
import { executionPermissions as workPermission } from '../src/modules/projects/constants/execution-permissions.constants';
import { trainingPermissions as p } from '../src/modules/training/constants/training-permissions.constants';
import { tasks, work } from './execution-fixture';
import { batchRoute, relativeDay, trainingFixture } from './phase112-fixture';

describe('Phase 11.2 private stipends and shared work', () => {
  let f: Awaited<ReturnType<typeof trainingFixture>>;
  beforeAll(async () => { f = await trainingFixture(); }, 55000);
  afterAll(async () => { await f?.app.close(); });

  it('keeps stipend eligibility, concurrent obligations and adjustments private', async () => {
    const batch = await f.createBatch({ kind: 'INTERNSHIP', offeringId: f.internship.id, planId: f.stipend.id, attendanceBasis: 'DAILY' });
    const intern = await f.enrollParticipant(batch.id, { startsOn: relativeDay(-12), endsOn: relativeDay(1),
      source: { type: 'DIRECT', clientId: f.quoteClient.id, terms: { currency: 'INR', gross: '0', discount: '0',
        tax: '0', advance: '0', terms: 'Unpaid customer agreement', stipendAmount: '500', stipendFrequency: 'WEEKLY',
        stipendConditions: 'Attendance and mentor approval' } } });
    const day = relativeDay(-11);
    await f.api().post(batchRoute(batch.id, 'attendance')).send({ day,
      entries: [{ placementId: intern.placementId, status: 'PRESENT' }] }).expect(201);
    const route = batchRoute(batch.id, 'enrollments/' + intern.placementId);
    await f.api().post(route + '/stipends').send({ periodStart: relativeDay(-12) }).expect(409);
    await f.api().post(route + '/stipend-policy').send({ startsOn: relativeDay(-12), eligible: false,
      minimumAttendance: 80, conditions: 'Review pending', reason: 'Awaiting sign-off' }).expect(201);
    await f.api().post(route + '/stipends').send({ periodStart: relativeDay(-12) }).expect(409);
    await f.api().post(route + '/stipend-policy').send({
      startsOn: relativeDay(-12), eligible: true, minimumAttendance: 80,
      conditions: 'Satisfies mentor review', reason: 'Confirmed isolated attendance',
    }).expect(201);
    const duplicate = await Promise.all([1, 2].map(() => f.api().post(route + '/stipends').send({ periodStart: relativeDay(-12) })));
    expect(duplicate.map(row => row.status)).toEqual([201, 201]);
    const id = duplicate[0].body.data.id;
    expect(duplicate[1].body.data.id).toBe(id);
    await f.api().post(route + '/stipends/' + id).send({ action: 'APPROVE', reason: 'Eligible' }).expect(201);
    await f.api().post(route + '/stipends/' + id).send({ action: 'ADJUST', amount: '-25', reason: 'Approved adjustment' }).expect(201);
    expect((await f.api().get(route + '/stipends').expect(200)).body.data.items[0])
      .toMatchObject({ payable: '475.00', status: 'APPROVED' });
    await f.grant(f.scoped.id, p.commercial, 'DEPARTMENT');
    await f.grant(f.scoped.id, p.stipend_view, 'ALL', 'DENY');
    await f.api(f.scoped.token).get(route + '/stipends').expect(403);
    const visible = (await f.api(f.scoped.token).get(route + '/commercial').expect(200)).body.data;
    expect(visible).not.toHaveProperty('stipendAmount');
    expect(JSON.stringify(visible)).not.toContain('500.00');
    const programs = await f.prisma.trainingStipendPolicy.count({ where: { enrollmentId: intern.id } });
    expect(programs).toBe(2);
    expect(await f.prisma.trainingStipend.count({ where: { enrollmentId: intern.id } })).toBe(1);
  });

  it.each(['FREE', 'FEE_BASED'] as const)('preserves the %s internship model', async model => {
    const planId = model === 'FREE' ? f.free.id : f.fee.id;
    const batch = await f.createBatch({ kind: 'INTERNSHIP', offeringId: f.internship.id, planId });
    const deal = await f.confirmed(f.internship.id, planId);
    const person = await f.enrollParticipant(batch.id, { source: { type: 'DEAL', dealId: deal.id } });
    expect(await f.prisma.trainingEnrollment.findUniqueOrThrow({ where: { id: person.id } }))
      .toMatchObject({ financialType: model, stipendAmount: null });
    await f.api().get(batchRoute(batch.id, 'enrollments/' + person.placementId + '/stipends')).expect(404);
  });

  it('validates relational Task context, blocks legacy timers and preserves approval and corrections', async () => {
    const batch = await f.createBatch(), next = await f.createBatch();
    const person = await f.enrollParticipant(batch.id);
    const meeting = (await f.session(batch.id).expect(201)).body.data;
    const payload = { workType: 'COURSE', offeringId: batch.offeringId, batchId: batch.id,
      sessionId: meeting.id, placementId: person.placementId, assigneeId: f.manager.id };
    const task = await f.task(payload);
    await f.api().post(tasks).send({ ...payload, batchId: next.id, title: 'Incorrect parent', description: 'Must fail',
      startDate: relativeDay(0) }).expect(400);
    const moved = await f.task(payload);
    const move = await f.api().patch(tasks + '/' + moved.id).send({ batchId: next.id }).expect(200);
    expect(move.body.data).toMatchObject({ batchId: next.id, sessionId: null, placementId: null });
    const list = await f.api().get(tasks).query({ workType: 'COURSE', batchId: batch.id, search: batch.name }).expect(200);
    expect(list.body.data.find((item: { id: string }) => item.id === task.id).training.batch.name).toBe(batch.name);
    await f.grant(f.scoped.id, p.view, 'ALL', 'DENY');
    try {
      await f.api(f.scoped.token).get(tasks + '/' + task.id).expect(404);
      const masked = await f.api(f.scoped.token).get(tasks).query({ search: batch.name }).expect(200);
      expect(masked.body.data).toEqual([]);
    } finally { await f.grant(f.scoped.id, p.view, 'DEPARTMENT'); }
    await f.api().post(tasks + '/' + task.id + '/timer/play').send({}).expect(409);
    await f.api().post(work + '/timers').send({ taskId: task.id, batchId: next.id, description: 'Invalid',
      operationKey: randomUUID() }).expect(409);
    const timer = (await f.api().post(work + '/timers').send({ taskId: task.id, description: 'Shared training timer',
      operationKey: randomUUID() }).expect(201)).body.data;
    expect(timer).toMatchObject({ batchId: batch.id, sessionId: meeting.id, placementId: person.placementId });
    const internal = await f.task({ assigneeId: f.manager.id });
    await f.api().post(tasks + '/' + internal.id + '/timer/play').send({}).expect(409);
    await f.api().post(work + '/' + timer.id + '/timer').send({ action: 'STOP', version: timer.version }).expect(201);
    await f.api().patch(tasks + '/' + task.id).send({ batchId: next.id }).expect(409);
    const start = new Date(Date.now() - 86_400_000), end = new Date(+start + 3600000);
    const entry = (await f.api().post(work).send({ taskId: task.id, description: 'Manual Course work',
      startedAt: start.toISOString(), endedAt: end.toISOString() }).expect(201)).body.data;
    await f.prisma.employeeCostRate.create({ data: { employeeId: f.manager.id, effectiveOn: new Date(relativeDay(-10)),
      amount: '1000', currency: 'INR' } });
    const submitted = (await f.api().post(work + '/' + entry.id + '/submit').send({ version: entry.version }).expect(201)).body.data;
    const reviewer = f.api(f.scoped.token);
    const approved = (await reviewer.post(work + '/' + entry.id + '/review').send({ version: submitted.version, status: 'APPROVED' }).expect(201)).body.data;
    expect(approved).not.toHaveProperty('costSnapshot');
    expect((await f.prisma.workLog.findUniqueOrThrow({ where: { id: entry.id } })).costSnapshot).toMatchObject({ state: 'COSTED', amount: '1000.00' });
    const correction = (await reviewer.post(work + '/' + entry.id + '/correct').send({ version: approved.version,
      startedAt: start.toISOString(), durationSeconds: 1800, reason: 'Corrected duration' }).expect(201)).body.data;
    expect(correction).toMatchObject({ batchId: batch.id, correctionOfId: entry.id });
    await f.grant(f.scoped.id, workPermission.workView, 'DEPARTMENT');
  }, 80000);
});
