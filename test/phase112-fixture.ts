import { randomUUID } from 'node:crypto';
import { addDays, isoDay, trainingDay } from '../src/modules/training/utils/training-dates.util';
import { trainingPermissions as p } from '../src/modules/training/constants/training-permissions.constants';
import { consent, publicDocs, tokenOf } from './commercial-document-fixture';
import { executionFixture } from './execution-fixture';
import { deals } from './deal-fixture';
import { item } from './quotation-fixture';

export const batches = '/api/training/batches';
export const batchRoute = (id: string, path = '') => batches + '/' + id + (path ? '/' + path : '');
export const tz = 'Asia/Kolkata';
export const relativeDay = (days: number) => isoDay(addDays(trainingDay(new Date(), tz), days));

export async function trainingFixture() {
  const f = await executionFixture();
  try {
    for (const permission of Object.values(p)) await f.grant(f.manager.id, permission);
    for (const permission of ['tasks.timer.play', 'tasks.timer.pause', 'tasks.timer.resume', 'tasks.timer.stop'])
      await f.grant(f.manager.id, permission);
    for (const permission of [p.view, p.attendance, 'tasks.view'])
      await f.grant(f.scoped.id, permission, 'DEPARTMENT');
    const module = await f.prisma.courseSyllabusModule.create({ data: { courseId: f.course.id, title: 'Fundamentals',
      createdById: f.manager.id, position: 1, topics: { create: { title: 'First topic', position: 1, createdById: f.manager.id } } } });
    await f.prisma.offeringPlan.update({ where: { id: f.coursePlan.id }, data: { certificateAvailable: true } });
    const batchInput = (fields: Record<string, unknown> = {}) => ({
      name: 'Training ' + randomUUID().slice(0, 7), kind: 'COURSE', offeringId: f.course.id, planId: f.coursePlan.id,
      departmentId: f.departmentId, coordinatorId: f.manager.id, trainerIds: [f.manager.id],
      capacity: 4, deliveryMode: 'HYBRID', timezone: tz, plannedStart: relativeDay(-14), plannedEnd: relativeDay(20),
      durationValue: 4, durationUnit: 'WEEK', attendanceBasis: 'SESSION', ...fields,
    });
    const createBatch = async (fields?: Record<string, unknown>) =>
      (await f.api().post(batches).send(batchInput(fields)).expect(201)).body.data;
    const profile = async (batchId: string, name = 'Participant ' + randomUUID().slice(0, 7)) =>
      (await f.api().post(batchRoute(batchId, 'participants')).send({ name }).expect(201)).body.data;
    const direct = () => ({ type: 'DIRECT', clientId: f.quoteClient.id,
      terms: { currency: 'INR', gross: '100', discount: '10', tax: '18', gstDetails: 'GST agreed',
        advance: '30', terms: 'Training with agreed registration' } });
    const enrollment = (participantId: string, fields: Record<string, unknown> = {}) => ({
      operationKey: randomUUID(), participantId, startsOn: relativeDay(-12), endsOn: relativeDay(10), source: direct(), ...fields,
    });
    const enroll = (batchId: string, input: object) => f.api().post(batchRoute(batchId, 'enrollments')).send(input);
    const enrollParticipant = async (id: string, fields: Record<string, unknown> = {}) => {
      const student = await profile(id);
      return (await enroll(id, enrollment(student.id, fields)).expect(201)).body.data;
    };
    const active = async (id: string) => {
      let row = await f.prisma.trainingBatch.findUniqueOrThrow({ where: { id } });
      for (const status of ['PLANNED', 'ACTIVE']) {
        await f.api().post(batchRoute(id, 'lifecycle')).send({ status, version: row.version, reason: 'Isolated lifecycle' }).expect(201);
        row = await f.prisma.trainingBatch.findUniqueOrThrow({ where: { id } });
      }
      return row;
    };
    const session = (id: string, date = relativeDay(-2), title = 'Training session', staff = [f.manager.id]) =>
      f.api().post(batchRoute(id, 'sessions')).send({ title, localDate: date, startTime: '10:00', endTime: '11:00', trainerIds: staff });
    const confirmed = async (offeringId = f.course.id, offeringPlanId = f.coursePlan.id) => {
      const draft = await f.addDeal(f.quoteClient.id, offeringId, { offeringPlanId, agreedScope: 'Training delivery' });
      return (await f.api().post(deals + '/' + draft.id + '/confirm').send({}).expect(200)).body.data;
    };
    const accepted = async () => {
      const quote = await f.createQuote({ advance: { mode: 'FIXED', value: '20' },
        items: [item('training', { source: 'CATALOG', offeringId: f.course.id, planId: f.coursePlan.id,
          taxMode: 'NONE', discount: null })] });
      const issued = await f.issue(quote);
      const token = tokenOf((await f.link(issued.document.id, ['view', 'accept'])).url);
      const selected = (await f.open.post(publicDocs + 'selection').send({ token, optionalKeys: [] }).expect(200)).body.data;
      await f.open.post(publicDocs + 'accept').send({ token, ...consent(selected.configurationHash) }).expect(200);
      return f.prisma.quotationAcceptance.findUniqueOrThrow({ where: { quotationId: quote.id } });
    };
    return { ...f, module, batchInput, createBatch, profile, enrollment, enroll, enrollParticipant, active, session, confirmed, accepted };
  } catch (error) {
    await f.app.close();
    throw error;
  }
}
