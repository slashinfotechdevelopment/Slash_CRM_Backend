import { trainingPermissions as p } from '../src/modules/training/constants/training-permissions.constants';
import { batchRoute, batches, relativeDay, trainingFixture } from './phase112-fixture';

describe('Phase 11.2 commercial allocation, scheduling, and learning', () => {
  let f: Awaited<ReturnType<typeof trainingFixture>>;
  beforeAll(async () => { f = await trainingFixture(); }, 55000);
  afterAll(async () => { await f?.app.close(); });

  it('serializes a selected accepted line and preserves the exact obligations', async () => {
    const accepted = await f.accepted();
    const a = await f.createBatch(), b = await f.createBatch();
    const [first, second] = await Promise.all([f.profile(a.id), f.profile(b.id)]);
    const source = { type: 'ACCEPTED_QUOTATION', acceptanceId: accepted.id, lineKey: 'training' };
    const responses = await Promise.all([f.enroll(a.id, f.enrollment(first.id, { source })),
      f.enroll(b.id, f.enrollment(second.id, { source }))]);
    expect(responses.map(response => response.status).sort()).toEqual([201, 409]);
    const allocation = await f.prisma.trainingEnrollment.findUniqueOrThrow({
      where: { acceptanceId_acceptanceLine: { acceptanceId: accepted.id, acceptanceLine: 'training' } },
    });
    const configuration = (accepted.acceptedSnapshot as { configuration: object }).configuration;
    expect(allocation.agreement).toMatchObject({ configuration, acceptedHash: accepted.acceptedHash, revisionId: accepted.revisionId });
    expect(await f.prisma.trainingEnrollment.count({ where: { acceptanceId: accepted.id } })).toBe(1);
  }, 80000);

  it('serializes capacity and request replay and freezes a confirmed Deal', async () => {
    const deal = await f.confirmed();
    const batch = await f.createBatch({ individual: true, capacity: 1 });
    const [a, b] = await Promise.all([f.profile(batch.id), f.profile(batch.id)]);
    const first = f.enrollment(a.id, { source: { type: 'DEAL', dealId: deal.id } });
    const replay = await Promise.all([f.enroll(batch.id, first), f.enroll(batch.id, first)]);
    expect(replay.map(response => response.status)).toEqual([201, 201]);
    expect(replay[0].body.data.id).toBe(replay[1].body.data.id);
    await f.enroll(batch.id, f.enrollment(b.id)).expect(409);
    const contest = await f.createBatch({ individual: true, capacity: 1 });
    const seats = await Promise.all([f.enroll(contest.id, f.enrollment(a.id)), f.enroll(contest.id, f.enrollment(b.id))]);
    expect(seats.map(response => response.status).sort()).toEqual([201, 409]);
    const another = await f.createBatch();
    await f.enroll(another.id, f.enrollment(b.id, { source: first.source })).expect(409);
    const row = await f.prisma.trainingEnrollment.findUniqueOrThrow({ where: { dealRevenueId: deal.id } });
    expect(row.agreement).toMatchObject({ snapshot: deal.confirmationSnapshot });
  });

  it('detects batch, participant and trainer overlaps and regenerates without duplicates', async () => {
    const a = await f.createBatch(), b = await f.createBatch({ trainerIds: [f.scoped.id] });
    const c = await f.createBatch();
    const student = await f.profile(a.id);
    await f.enroll(a.id, f.enrollment(student.id)).expect(201);
    await f.enroll(b.id, f.enrollment(student.id)).expect(201);
    const date = relativeDay(3);
    await f.session(a.id, date).expect(201);
    await f.session(a.id, date).expect(409);
    await f.session(b.id, date, 'Participant overlap', [f.scoped.id]).expect(409);
    await f.session(c.id, date).expect(409);
    const day = relativeDay(5);
    const api = f.api();
    const result = await api.post(batchRoute(a.id, 'rules')).send({ title: 'Recurring supervision',
      startsOn: day, endsOn: day, weekdays: [new Date(day).getUTCDay()], startTime: '12:00', endTime: '13:00',
      trainerIds: [f.manager.id] }).expect(201);
    const ruleId = result.body.data.rule.id;
    const responses = await Promise.all([1, 2].map(() => api.post(batchRoute(a.id, 'rules/' + ruleId)).send({ action: 'GENERATE' })));
    expect(responses.map(row => row.body.data.generated)).toEqual([0, 0]);
    expect(await f.prisma.trainingSession.count({ where: { ruleId } })).toBe(1);
  });

  it('computes one attendance basis and records audited evidence and final eligibility', async () => {
    const batch = await f.createBatch({ attendanceBasis: 'DAILY', minimumAttendance: 80,
      requireSyllabus: true, requireActivities: true, minimumEvaluation: 60 });
    await f.active(batch.id);
    const row = await f.enrollParticipant(batch.id, { endsOn: relativeDay(-1) });
    const session = (await f.session(batch.id).expect(201)).body.data;
    await f.api().post(batchRoute(batch.id, 'sessions/' + session.id + '/status')).send({
      status: 'COMPLETED', version: session.version, reason: 'Delivered' }).expect(201);
    const mark = (value: string, sessionId?: string, reason?: string) => f.api().post(batchRoute(batch.id, 'attendance')).send({
      day: relativeDay(-2), sessionId, entries: [{ placementId: row.placementId, status: value }], reason,
    });
    await mark('PRESENT').expect(201);
    await mark('ABSENT', session.id).expect(201);
    await mark('LATE').expect(400);
    await mark('LATE', undefined, 'Reviewed sign-in').expect(201);
    const read = await f.api().get(batchRoute(batch.id, 'attendance')).expect(200);
    expect(read.body.data.aggregate).toMatchObject({ expected: 1, ABSENT: 0, LATE: 1, percent: 100 });
    const topic = await f.prisma.trainingTopic.findFirstOrThrow({ where: { batchId: batch.id } });
    await f.api().post(batchRoute(batch.id, 'topics/' + topic.id)).send({ covered: true, reason: 'Delivered' }).expect(201);
    const activity = (await f.api().post(batchRoute(batch.id, 'activities')).send({ title: 'Exercise', kind: 'EXERCISE',
      instructions: 'Text evidence', required: true }).expect(201)).body.data;
    const url = batchRoute(batch.id, 'activities/' + activity.id + '/submissions/' + row.placementId);
    await f.api().post(url).send({ status: 'SUBMITTED', evidence: 'Text response' }).expect(201);
    await f.api().post(url).send({ status: 'COMPLETED', feedback: 'Reviewed evidence' }).expect(201);
    const exam = (await f.api().post(batchRoute(batch.id, 'assessments')).send({ title: 'Review', maximum: '50', required: true }).expect(201)).body.data;
    await f.api().post(batchRoute(batch.id, 'assessments/' + exam.id + '/evaluations/' + row.placementId))
      .send({ marks: '45', grade: 'A', evaluatedOn: relativeDay(-1) }).expect(201);
    await f.api().post(batchRoute(batch.id, 'enrollments/' + row.placementId + '/complete')).send({
      result: 'PASSED', date: relativeDay(-1) }).expect(201);
    expect(await f.prisma.trainingEnrollment.findUniqueOrThrow({ where: { id: row.id } }))
      .toMatchObject({ result: 'PASSED', certificateEligible: true });
    expect(await f.prisma.auditLog.count({ where: { entityType: 'TrainingCompletionEvidence', entityId: row.id } })).toBe(1);
    await mark('ABSENT', undefined, 'Post-final edit').expect(409);
  });

  it('preserves the source placement and terms across an approved transfer and extension', async () => {
    const a = await f.createBatch(), b = await f.createBatch();
    const person = await f.enrollParticipant(a.id);
    const prior = await f.prisma.trainingEnrollment.findUniqueOrThrow({ where: { id: person.id } });
    await f.api().post(batchRoute(a.id, 'enrollments/' + person.placementId + '/change')).send({
      kind: 'TRANSFER', destinationId: b.id, effectiveOn: relativeDay(2), reason: 'Requested group change',
    }).expect(201);
    const current = await f.prisma.trainingPlacement.findFirstOrThrow({ where: { enrollmentId: person.id, activeSlot: 1 } });
    await f.api().post(batchRoute(b.id, 'enrollments/' + current.id + '/change')).send({
      kind: 'EXTENSION', effectiveOn: relativeDay(19), reason: 'Extra practice', additionalTerms: 'Proposed 50 INR',
    }).expect(201);
    await expect(f.prisma.trainingEnrollment.update({ where: { id: person.id }, data: { net: '0', total: '18' } })).rejects.toThrow();
    expect(await f.prisma.trainingEnrollment.findUniqueOrThrow({ where: { id: person.id } })).toEqual(prior);
    expect(await f.prisma.trainingPlacement.findUniqueOrThrow({ where: { id: person.placementId } }))
      .toMatchObject({ activeSlot: null, endsOn: new Date(relativeDay(1)) });
    expect(await f.prisma.trainingEnrollmentChange.count({ where: { enrollmentId: person.id } })).toBe(2);
  });

  it('keeps uploads fail closed while textual evidence remains available', async () => {
    const batch = await f.createBatch();
    f.setScannerEnabled(false);
    try {
      await f.api().post(batchRoute(batch.id, 'documents'))
        .attach('file', Buffer.from('%PDF-1.4 isolated'), { filename: 'evidence.pdf', contentType: 'application/pdf' }).expect(503);
    } finally { f.setScannerEnabled(true); }
    expect(await f.prisma.trainingDocument.count({ where: { batchId: batch.id } })).toBe(0);
    await f.api().get(batchRoute(batch.id, 'documents')).expect(200);
  });

  it('honors scope and explicit denies even when the batch is known', async () => {
    const visible = await f.createBatch(), hidden = await f.createBatch();
    await f.prisma.trainingBatch.update({ where: { id: hidden.id }, data: { departmentId: f.other.id } });
    await f.api(f.scoped.token).get(batchRoute(visible.id)).expect(200);
    await f.api(f.scoped.token).get(batchRoute(hidden.id)).expect(404);
    await f.api(f.stranger.token).get(batches).expect(403);
    const assigned = await f.createBatch({ trainerIds: [f.scoped.id] });
    await f.grant(f.scoped.id, p.view, 'ASSIGNED');
    await f.api(f.scoped.token).get(batchRoute(assigned.id)).expect(200);
    await f.api(f.scoped.token).get(batchRoute(visible.id)).expect(404);
    await f.grant(f.scoped.id, p.view, 'OWN');
    await f.api(f.scoped.token).get(batchRoute(assigned.id)).expect(404);
    await f.prisma.trainingBatch.update({ where: { id: assigned.id }, data: { createdById: f.scoped.id } });
    await f.api(f.scoped.token).get(batchRoute(assigned.id)).expect(200);
    await f.grant(f.scoped.id, p.view, 'ALL', 'DENY');
    try {
      await f.api(f.scoped.token).get(batchRoute(visible.id)).expect(403);
    } finally {
      await f.grant(f.scoped.id, p.view, 'DEPARTMENT');
    }
    const links = await f.api().get('/api/training/related/employee/' + f.manager.id).expect(200);
    expect(links.body.data.some((item: { id: string }) => item.id === visible.id)).toBe(true);
  });
});
