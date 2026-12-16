import { punctualityBasis } from './workforce-metrics.repository';
import { points } from '../types/insight-contract.types';
import { date, iso, type SourceQuery, type WidgetContext } from '../utils/insight-query.util';
import { batches, projects, tasks } from './execution-scope.repository';
import { optionalScope } from '../services/insight-access.service';
import { punchRecords, taskRecords } from './personal-performance-report.repository';
import { leads } from './sales-scope.repository';

export const quickActions: SourceQuery = async c => {
  const options = [
    ['attendance.check_in', 'Check in', '/attendance/my'],
    ['leave.apply', 'Request leave', '/leave/my'],
    ['work_logs.record', 'Record work', '/execution/work-logs', 'work_logs.view'],
    ['billing.create', 'Create billing document', '/finance/documents/new'],
    ['execution_projects.create', 'Create project', '/execution/projects/new'],
    ['execution_training.create', 'Create course batch', '/execution/courses/new', 'execution_training.view'],
  ];
  return { links: { points: [], links: options.filter(([code,,, view]) => c.grants.can(code) && (!view || c.grants.can(view)))
    .map(([, label, path]) => ({ label, path })) } };
};

export const upcoming: SourceQuery = async c => {
  const { tx, grants, period, actor } = c;
  const starts = { gte: period.now, lt: new Date(period.now.getTime() + 30 * 86400000) };
  const followUps = grants.can('leads.view') ? await tx.leadFollowUp.findMany({
    where: { assignedToId: actor.sub, lead: await leads({ ...c, personal: false, filters: {} }), scheduledAt: starts, status: 'PENDING' },
    orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }], take: 5, select: { scheduledAt: true, lead: { select: { id: true, leadCode: true } } },
  }) : [];
  const sessions = grants.can('execution_training.view') ? await tx.trainingSession.findMany({
    where: { batch: await batches(c), startsAt: starts, status: 'SCHEDULED' },
    orderBy: [{ startsAt: 'asc' }, { id: 'asc' }], take: 5, select: { startsAt: true, title: true,
      batch: { select: { kind: true, id: true } } },
  }) : [];
  const noFilters = { ...c, filters: {} };
  const taskScope = grants.can('tasks.view') || grants.can('tasks.view_own') ? await optionalScope(tasks(noFilters)) : null;
  const dueDates = { gte: period.today, lt: new Date(+period.today + 30 * 86400000) };
  const project = grants.can('execution_projects.view') ? await optionalScope(projects(noFilters)) : null;
  const [due, milestones] = await Promise.all([
    taskScope ? tx.task.findMany({ where: { AND: [taskScope, { dueDate: dueDates, status: { notIn: ['COMPLETED', 'CANCELLED'] } }] },
      orderBy: [{ dueDate: 'asc' }, { id: 'asc' }], take: 5, select: { id: true, title: true, dueDate: true } }) : [],
    project ? tx.projectMilestone.findMany({ where: { project, plannedEnd: dueDates,
      status: { notIn: ['COMPLETED', 'CANCELLED'] } }, orderBy: [{ plannedEnd: 'asc' }, { id: 'asc' }], take: 5,
      select: { projectId: true, name: true, plannedEnd: true } }) : [],
  ]);
  return { upcoming: {
    points: [...points({ 'Upcoming follow-ups shown': followUps.length, 'Upcoming sessions shown': sessions.length,
      'Due tasks shown': due.length, 'Due milestones shown': milestones.length }),
      ...followUps.map(row => ({ label: row.lead.leadCode, value: iso(row.scheduledAt) })),
      ...sessions.map(row => ({ label: row.title, value: iso(row.startsAt) })),
      ...due.map(row => ({ label: row.title, value: iso(row.dueDate) })),
      ...milestones.map(row => ({ label: row.name, value: date(row.plannedEnd) }))],
    links: [...due.map(row => ({ label: row.title, path: '/tasks/' + row.id })),
      ...milestones.map(row => ({ label: row.name, path: '/execution/projects/' + row.projectId })),
      ...followUps.map(row => ({ label: row.lead.leadCode, path: '/leads/' + row.lead.id })),
      ...sessions.map(row => ({ label: row.title, path: '/execution/' + (row.batch.kind === 'COURSE' ? 'courses/' : 'internships/') + row.batch.id }))],
  } };
};

export async function personalPerformance(c: WidgetContext, workHours: Awaited<ReturnType<SourceQuery>>[string]) {
  const { period } = c;
  const forPeriod = async (time: typeof period.timestamps, days: typeof period.dates) => {
    const [tasks, attendance] = await Promise.all([taskRecords(c, time), punchRecords(c, days)]);
    return points({
      'Completed tasks': tasks?.['Completed tasks'] ?? null, 'Measured task deadlines': tasks?.['Measured task deadlines'] ?? null,
      'Completed on time': tasks?.['Completed on time'] ?? null,
      'Measured check-ins': attendance?.['Measured check-ins'] ?? null, 'On-time check-ins under current shift policy': attendance?.['On-time check-ins under current shift policy'] ?? null,
    });
  };
  const current = (await forPeriod(period.timestamps, period.dates)).map(point => {
    const part = ['Completed tasks', 'Measured task deadlines'].includes(point.label) ? 'TASKS'
      : point.label === 'Completed on time' ? 'ON_TIME_TASKS' : point.label === 'On-time check-ins under current shift policy' ? 'ON_TIME_ATTENDANCE' : 'ATTENDANCE';
    return { ...point, filter: { part } };
  });
  const prior = await forPeriod(period.previousTimestamps, period.previousDates);
  const hours = (items: typeof workHours.points) => items.filter(point => ['Recorded hours', 'Approved hours'].includes(point.label));
  return { points: [...current, { label: 'Exact historical punctuality', value: null }, ...hours(workHours.points).map(point => ({
    ...point, filter: { part: point.label === 'Approved hours' ? 'APPROVED_WORK' : 'RECORDED_WORK' },
  }))], previous: [...prior, ...hours(workHours.previous ?? [])],
    note: 'Task deadlines use completed tasks with a due date. ' + punctualityBasis };
}

