import { optionalScope } from '../services/insight-access.service';
import { points, type Report } from '../types/insight-contract.types';
import { date, hrs, iso, type QueryContext, type ReportContext } from '../utils/insight-query.util';
import { attendancePunctuality, punctualityBasis } from './workforce-metrics.repository';
import { tasks, work } from './execution-scope.repository';

const batchSize = 500;

export async function personalPerformanceReport(context: ReportContext): Promise<Report> {
  const c = { ...context, personal: true };
  const start = c.skip, end = start + c.size, part = c.filters.part;
  let total = 0;
  const rows: Report['rows'] = [];
  const emit = (row: Report['rows'][number]) => {
    if (total >= start && total < end) rows.push(row);
    total++;
  };
  const taskCounts = !part || part === 'TASKS' || part === 'ON_TIME_TASKS' ? await taskRecords(c, c.period.timestamps, emit) : null;
  const attendanceCounts = !part || part === 'ATTENDANCE' || part === 'ON_TIME_ATTENDANCE' ? await punchRecords(c, c.period.dates, emit) : null;
  const workTotals = !part || part === 'RECORDED_WORK' || part === 'APPROVED_WORK' ? await workRecords(c, emit) : null;
  return { total, rows, summary: points({ ...taskCounts, ...attendanceCounts, ...workTotals,
    ...(attendanceCounts ? { 'Punctuality basis': punctualityBasis, 'Exact historical punctuality': null } : {}) }) };
}

type Emit = (row: Report['rows'][number]) => void;

export async function taskRecords(c: QueryContext, window = c.period.timestamps, emit?: Emit) {
  const scope = c.grants.can('tasks.view') || c.grants.can('tasks.view_own') ? await optionalScope(tasks(c)) : null;
  if (!scope) return null;
  const transition = { newStatus: 'COMPLETED' as const, createdAt: window };
  let after: string | undefined;
  let all = 0, measured = 0, onTime = 0;
  for (;;) {
    const batch = await c.tx.task.findMany({ where: { AND: [scope, { id: { gt: after }, status: { not: 'CANCELLED' },
      statusHistory: { some: transition } }] }, take: batchSize, orderBy: { id: 'asc' },
      select: { id: true, taskCode: true, dueDate: true, statusHistory: { where: transition,
        select: { createdAt: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 1 } },
    });
    for (const row of batch) {
      const complete = row.statusHistory[0].createdAt;
      const limit = row.dueDate && c.period.toTimestamps({ gte: row.dueDate, lt: new Date(+row.dueDate + 86400000) }).lt;
      const met = limit !== null && complete < limit;
      all++;
      if (limit) measured++;
      if (met) onTime++;
      if (c.filters.part !== 'ON_TIME_TASKS' || met)
        emit?.({ Type: 'Task completion', Record: row.taskCode, Date: iso(complete), Value: date(row.dueDate), Status: met ? 'On time' : limit ? 'Late' : 'No deadline' });
    }
    if (batch.length < batchSize) return { 'Completed tasks': all, 'Measured task deadlines': measured, 'Completed on time': onTime };
    after = batch[batch.length - 1].id;
  }
}

export async function punchRecords(c: QueryContext, attendanceDate = c.period.dates, emit?: Emit) {
  if (c.grants.denied('attendance.view')) return null;
  const summary = await attendancePunctuality(c, { userId: c.actor.sub, attendanceDate }, (day, checkIn, late) => {
    if (c.filters.part !== 'ON_TIME_ATTENDANCE' || !late)
      emit?.({ Type: 'Check-in', Record: date(day), Date: iso(checkIn), Value: null, Status: late ? 'Late under current shift policy' : 'On time under current shift policy' });
  });
  return { 'Measured check-ins': summary.measured, 'On-time check-ins under current shift policy': summary.measured - summary.late };
}

async function workRecords(c: ReportContext, emit: Emit) {
  let after: string | undefined;
  let total = 0, approved = 0;
  const scope = await work(c);
  for (;;) {
    const batch = await c.tx.workLog.findMany({ where: { AND: [scope, { id: { gt: after }, workDate: c.period.dates,
      NOT: { correction: { is: { status: 'APPROVED' } } } }] }, take: batchSize, orderBy: { id: 'asc' },
      select: { id: true, workDate: true, status: true, recordedSeconds: true } });
    for (const row of batch) {
      total += row.recordedSeconds;
      if (row.status === 'APPROVED') approved += row.recordedSeconds;
      if (c.filters.part !== 'APPROVED_WORK' || row.status === 'APPROVED')
        emit({ Type: 'Work Log', Record: row.id, Date: date(row.workDate), Value: hrs(row.recordedSeconds), Status: row.status });
    }
    if (batch.length < batchSize) return { 'Recorded hours': hrs(total), 'Approved hours': hrs(approved) };
    after = batch[batch.length - 1].id;
  }
}
