import type { TrainingProgressService } from '../../training/services/training-progress.service';
import { trainingLinkedWork, trainingStaff, currentEligibility } from './training-workload.repository';
import { trainingPermissions as p } from '../../training/constants/training-permissions.constants';
import { distribution, points } from '../types/insight-contract.types';
import { countTrend, total, wants, type Metrics, type WidgetContext } from '../utils/insight-query.util';
import { batches } from './execution-scope.repository';

export async function trainingMetrics(c: WidgetContext, progress: TrainingProgressService): Promise<Metrics> {
  const { tx, period } = c;
  const batch = await batches(c);
  const result: Metrics = {};
  const state = await tx.trainingBatch.groupBy({ by: ['kind', 'status'], where: batch, _count: true });
  const overview = { points: points({ Batches: total(state),
    Courses: total(state.filter(row => row.kind === 'COURSE')),
    Internships: total(state.filter(row => row.kind === 'INTERNSHIP')) }) };
  result.overview = overview;
  result.personal = { ...overview, points: [...overview.points] };
  result.states = { points: distribution(state, row => row.kind + ' · ' + row.status) };
  result.course = { points: distribution(state.filter(row => row.kind === 'COURSE'), row => row.status)
    .map(point => ({ ...point, filter: { status: point.label } })) };
  result.internship = { points: distribution(state.filter(row => row.kind === 'INTERNSHIP'), row => row.status)
    .map(point => ({ ...point, filter: { status: point.label } })) };
  const placement = { activeSlot: 1, batch };
  if (wants(c, 'enrollment', 'capacity', 'personal')) {
    const enrolled = await tx.trainingPlacement.count({ where: placement });
    result.enrollment = { points: points({ 'Active enrollments': enrolled }) };
    if (wants(c, 'capacity')) {
      const capacity = await tx.trainingBatch.aggregate({ where: { AND: [batch,
        { status: { notIn: ['COMPLETED', 'CLOSED', 'CANCELLED'] } }] }, _sum: { capacity: true } });
      const occupied = await tx.trainingPlacement.count({ where: { activeSlot: 1, batch: { AND: [batch,
        { status: { notIn: ['COMPLETED', 'CLOSED', 'CANCELLED'] } }] } } });
      result.capacity = { points: points({ 'Seats in open batches': capacity._sum.capacity ?? 0, Occupied: occupied }) };
    }
  }
  if (wants(c, 'sessions', 'upcoming', 'personal')) {
    const upcoming = await tx.trainingSession.count({ where: { batch, startsAt: { gte: period.now }, status: 'SCHEDULED' } });
    result.upcoming = { points: points({ 'Upcoming sessions': upcoming }) };
    if (wants(c, 'personal')) result.personal = { points: [...overview.points.map((point, i) => ({
      ...point, filter: i ? { part: i === 1 ? 'COURSE' : 'INTERNSHIP' } : undefined,
    })), { ...result.upcoming.points[0], filter: { part: 'UPCOMING' } }] };
    if (wants(c, 'sessions')) {
      const totals = async (startsAt: typeof period.timestamps) => distribution(await tx.trainingSession.groupBy({
        by: ['status'], where: { batch, startsAt }, _count: true,
      }), row => row.status);
      result.sessions = { points: await totals(period.timestamps), previous: await totals(period.previousTimestamps) };
    }
  }
  if (wants(c, 'attendance')) {
    const permitted = await batches(c, undefined, p.attendance);
    const totals = async (day: typeof period.dates) => distribution(await tx.trainingAttendance.groupBy({
      by: ['status'], where: { batch: permitted, day }, _count: true,
    }), row => row.status);
    result.attendance = { points: await totals(period.dates), previous: await totals(period.previousDates) };
  }
  if (wants(c, 'syllabus', 'activities')) {
    const permitted = await batches(c, undefined, p.learning);
    if (wants(c, 'syllabus')) result.syllabus = { points: points({
      'Topics': await tx.trainingTopic.count({ where: { batch: permitted } }),
      'Covered topics': await tx.trainingTopic.count({ where: { batch: permitted, coveredAt: { not: null } } }),
    }) };
    if (wants(c, 'activities')) result.activities = { points: points({
      'Activities': await tx.trainingActivity.count({ where: { batch: permitted } }),
      'Due activities': await tx.trainingActivity.count({ where: { batch: permitted, dueOn: { lt: period.today } } }),
    }) };
  }
  if (wants(c, 'trainers')) result.trainers = await trainingStaff(c, 'COURSE');
  if (wants(c, 'mentors')) result.mentors = await trainingStaff(c, 'INTERNSHIP');
  if (wants(c, 'overview')) result.overview.points.push(...(await trainingLinkedWork(c, batch)).map((point, i) => ({
    ...point, report: 'training-work', filter: { part: ['TASKS', 'LOGS', 'LOGS', 'APPROVED'][i] },
  })));
  if (wants(c, 'eligibility')) result.eligibility = await currentEligibility(c, batch, progress);
  if (wants(c, 'trend')) {
    const count = (createdAt: typeof period.timestamps) => tx.trainingBatch.count({ where: { AND: [batch, { createdAt }] } });
    result.trend = { points: await countTrend(period, count),
      previous: points({ 'Batches created': await count(period.previousTimestamps) }) };
  }
  return result;
};

