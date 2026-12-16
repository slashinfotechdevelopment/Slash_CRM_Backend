import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { TrainingProgressService } from '../src/modules/training/services/training-progress.service';
import { batchRoute, relativeDay, trainingFixture } from './phase112-fixture';

jest.setTimeout(210000);
const base = '/api/insights';
const key = () => randomUUID().replaceAll('-', '').padEnd(64, '0');

it('bounds SQL by pages and matches participant eligibility across 2,500 active placements', async () => {
  expect(process.env.DB_NAME).toMatch(/^slash_legacy_test_phase16_restore_[a-f0-9]{12}$/);
  const f = await trainingFixture();
  try {
    for (const code of ['insights.reports', 'insights.export', 'tasks.view', 'work_logs.view'])
      await f.grant(f.manager.id, code);
    const nonce = randomUUID().slice(0, 6);
    const start = new Date(relativeDay(-12) + 'T00:00:00Z');
    const day = new Date(relativeDay(-8) + 'T00:00:00Z');
    const end = new Date(relativeDay(10) + 'T00:00:00Z');
    const ids: string[] = [];
    for (let index = 0; index < 20; index++) {
      const course = index % 2 === 0;
      const batch = await f.createBatch({ capacity: 160, attendanceBasis: course ? 'DAILY' : 'SESSION', kind: course ? 'COURSE' : 'INTERNSHIP',
        offeringId: course ? f.course.id : f.internship.id, planId: course ? f.coursePlan.id : f.stipend.id,
      });
      await f.prisma.trainingBatch.update({ where: { id: batch.id },
        data: { minimumAttendance: 80, requireActivities: true, requireSyllabus: false } });
      ids.push(batch.id);
    }
    const sessions = await Promise.all(ids.map((batchId, index) => index % 2 === 0 ? null : f.prisma.trainingSession.create({
      data: { batchId, title: 'Completed session', localDay: day, startsAt: new Date(+day + 36000000),
        endsAt: new Date(+day + 39600000), status: 'COMPLETED' },
    })));
    const activities = await Promise.all(ids.map(batchId => f.prisma.trainingActivity.create({
      data: { batchId, title: 'Required activity', kind: 'ASSIGNMENT', required: true, dueOn: day, instructions: 'Complete the activity' },
    })));
    const assessments = await Promise.all(ids.map(batchId => f.prisma.trainingAssessment.create({
      data: { batchId, title: 'Required assessment', required: true, maximum: 100 },
    })));
    async function seed(from: number, to: number) {
      for (let offset = from; offset < to; offset += 250) {
        const entries = Array.from({ length: Math.min(250, to - offset) }, (_, i) => {
          const index = i + offset, batch = index % ids.length;
          return { index, batch, batchId: ids[batch], suffix: nonce + index, ready: Math.floor(index / 20) % 2 === 0 };
        });
        await f.prisma.trainingParticipant.createMany({ data: entries.map(row => ({
          id: 'p5p' + row.suffix, name: 'Training scale ' + row.index, createdById: f.manager.id,
        })) });
        await f.prisma.trainingEnrollment.createMany({ data: entries.map(row => {
          const course = row.batch % 2 === 0;
          return { id: 'p5e' + row.suffix, participantId: 'p5p' + row.suffix, clientId: f.quoteClient.id,
            createdById: f.manager.id, operationKey: randomUUID(), requestHash: key(), source: 'DIRECT', agreement: {},
            startsOn: start, endsOn: end, currency: 'INR', financialType: course ? null : 'STIPEND_BASED',
            stipendAmount: course ? null : 500, stipendFrequency: course ? null : 'WEEKLY',
            stipendConditions: course ? null : 'Mentor review', net: course ? 100 : 0, tax: 0, total: course ? 100 : 0 };
        }) });
        await f.prisma.trainingPlacement.createMany({ data: entries.flatMap(row => {
          const active = { id: 'p5a' + row.suffix, enrollmentId: 'p5e' + row.suffix, participantId: 'p5p' + row.suffix,
            batchId: row.batchId, startsOn: start, activeSlot: 1 as number | null, endsOn: null as Date | null };
          return row.index < 40 ? [active, { ...active, id: 'p5t' + row.suffix, batchId: ids[(row.batch + 2) % ids.length],
            activeSlot: null, endsOn: day }] : [active];
        }) });
        await f.prisma.trainingAttendance.createMany({ data: entries.map(row => ({
          placementId: 'p5a' + row.suffix, batchId: row.batchId, day,
          sessionId: sessions[row.batch]?.id, slot: sessions[row.batch]?.id ?? relativeDay(-8),
          status: row.ready ? 'PRESENT' : 'ABSENT', markedById: f.manager.id,
        })) });
        await f.prisma.trainingSubmission.createMany({ data: entries.filter(row => row.ready).map(row => ({
          placementId: 'p5a' + row.suffix, activityId: activities[row.batch].id, status: 'COMPLETED',
          reviewedById: f.manager.id, batchId: row.batchId,
        })) });
        await f.prisma.trainingEvaluation.createMany({ data: entries.filter(row => row.ready).map(row => ({
          batchId: row.batchId, placementId: 'p5a' + row.suffix, assessmentId: assessments[row.batch].id, marks: 95, evaluatedOn: day, evaluatorId: f.manager.id,
        })) });
      }
    }
    const api = f.api();
    const baseline = process.env.SLASH_PHASE16_SCALE_BASELINE === '1';
    const questions = async () => Number((await f.prisma.$queryRaw<{ Value: string }[]>`SHOW GLOBAL STATUS LIKE 'Questions'`)[0].Value);
    const period = { department: f.departmentId };
    const metrics = [];
    let previous = 0;
    for (const size of [130, 262, 514, 2500]) {
      await seed(previous, size);
      previous = size;
      const before = await questions(), heap = process.memoryUsage().heapUsed, start = performance.now();
      const response = await api.get(base + '/dashboard/training').query(period);
      const dash = response.body.data;
      const ms = Math.round(performance.now() - start);
      const heapMB = Number(((process.memoryUsage().heapUsed - heap) / 1048576).toFixed(2));
      const sql = await questions() - before - 1;
      const widget = dash?.items?.find((widget: { key: string }) => widget.key === 'training.completion-eligibility');
      const metric = widget?.metric;
      if (baseline) {
        metrics.push({ size, ms, sql, heapMB, status: response.status, error: widget?.error ?? response.body.message,
          eligible: metric?.points[2]?.value });
        continue;
      }
      expect(response.status).toBe(200);
      expect(metric.points.find((p: { label: string }) => p.label === 'Active placements').value).toBe(size);
      expect(sql).toBeLessThan(180 + 14 * Math.ceil(size / 100));
      metrics.push({ size, ms, sql, heapMB, eligible: metric.points[2].value });
    }
    if (baseline) {
      console.log('P3_SAME_FIXTURE_TRAINING_SCALE', JSON.stringify(metrics));
      return;
    }
    expect(metrics.at(-1)!.sql - metrics[0].sql).toBeLessThan(14 * 24);
    console.log('P5_TRAINING_SCALE', JSON.stringify(metrics));
    const ready = (await api.get(base + '/reports/training-eligibility').query({ ...period, part: 'READY' }).expect(200)).body.data;
    expect(ready.total).toBe(metrics.at(-1)!.eligible);
    const exported = await api.get(base + '/reports/training-eligibility/export/csv').query({ ...period, part: 'READY' }).expect(200);
    expect(exported.text).toContain('"Matching records","' + ready.total + '"');
    for (const index of [0, 1, 20, 21]) {
      const batch = ids[index % 20], placementId = 'p5a' + nonce + index;
      const details = (await api.get(batchRoute(batch, 'progress')).query({ placementId }).expect(200)).body.data.items[0];
      const before = await f.prisma.$transaction(async tx => {
        const rule = await tx.trainingBatch.findUniqueOrThrow({ where: { id: batch } });
        return f.app.get(TrainingProgressService)['metrics'](tx, rule, placementId, start, end);
      });
      expect(details).toMatchObject(before);
      const list = (await api.get(base + '/reports/training-eligibility').query({ batch, limit: 100 }).expect(200)).body.data.rows;
      expect(list).toContainEqual(expect.objectContaining({ Placement: placementId,
        'Ready for review': details.eligible ? 'Yes' : 'No', Requirements: details.unmet.join(', ') }));
      expect(details.eligible).toBe(index < 20);
      expect(details.unmet).toEqual(index < 20 ? [] : ['ATTENDANCE', 'ACTIVITIES', 'EVALUATION']);
    }
    await f.grant(f.scoped.id, 'insights.reports');
    const permitted = (await f.api(f.scoped.token).get(base + '/reports/training-eligibility').query(period).expect(200)).body.data;
    expect(permitted.total).toBe(2500);
    await f.grant(f.scoped.id, 'execution_training.view', 'ALL', 'DENY');
    await f.api(f.scoped.token).get(base + '/reports/training-eligibility').query(period).expect(403);
  } finally {
    await f.app.close();
  }
});
