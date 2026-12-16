import type { Prisma } from '../../../generated/prisma/client';
import { active } from '../../clients/services/client-access.service';
import { optionalScope } from '../services/insight-access.service';
import type { TrainingProgressService } from '../../training/services/training-progress.service';
import { trainingPermissions as p } from '../../training/constants/training-permissions.constants';
import { points } from '../types/insight-contract.types';
import { hrs, type ReportContext, type WidgetContext } from '../utils/insight-query.util';
import { batches, tasks, work } from './execution-scope.repository';
import { linkedTrainingLogs, linkedTrainingTasks } from './training-linked-report.repository';

export async function trainingLinkedWork(c: WidgetContext, batch: Prisma.TrainingBatchWhereInput) {
  const task = c.grants.can('tasks.view') ? await optionalScope(linkedTrainingTasks(c, batch)) : null;
  const log = c.grants.can('work_logs.view') ? await optionalScope(linkedTrainingLogs(c, batch)) : null;
  const [linked, time] = await Promise.all([
    task ? c.tx.task.count({ where: task }) : null,
    log ? c.tx.workLog.groupBy({ by: ['status'], where: log, _count: true, _sum: { recordedSeconds: true } }) : null,
  ]);
  return points({ 'Linked tasks': linked, 'Linked Work Logs in period': time?.reduce((sum, row) => sum + row._count, 0) ?? null,
    'Recorded hours in period': time ? hrs(time.reduce((sum, row) => sum + (row._sum.recordedSeconds ?? 0), 0)) : null,
    'Approved hours in period': time ? hrs(time.find(row => row.status === 'APPROVED')?._sum.recordedSeconds) : null });
}

export async function trainingStaff(c: WidgetContext, kind: 'COURSE' | 'INTERNSHIP') {
  const { tx, period } = c;
  const batch = await batches(c, kind);
  const staff = await tx.trainingTrainer.groupBy({ by: ['employeeId'], where: { activeSlot: 1, employee: active, batch },
    _count: true, orderBy: [{ _count: { employeeId: 'desc' } }, { employeeId: 'asc' }], take: 20 });
  const employeeId = { in: staff.map(row => row.employeeId) };
  const attendance = c.grants.can(p.attendance) ? await optionalScope(batches(c, kind, p.attendance)) : null;
  const learning = c.grants.can(p.learning) ? await optionalScope(batches(c, kind, p.learning)) : null;
  const log = c.grants.can('work_logs.view') ? await optionalScope(work({ ...c, filters: {} })) : null;
  const task = c.grants.can('tasks.view') ? await optionalScope(tasks({ ...c, filters: {} })) : null;
  const [names, sessions, upcoming, marked, evaluated, logged, assigned] = await Promise.all([
    tx.user.findMany({ where: { id: employeeId, userType: { code: 'EMPLOYEE' } }, select: { id: true, name: true } }),
    tx.trainingSessionTrainer.groupBy({ by: ['employeeId'], where: { employeeId, session: {
      batch, startsAt: period.timestamps, status: 'COMPLETED',
    } }, _count: true }),
    tx.trainingSessionTrainer.groupBy({ by: ['employeeId'], where: { employeeId, session: {
      batch, startsAt: { gte: period.now }, status: 'SCHEDULED',
    } }, _count: true }),
    attendance ? tx.trainingAttendance.groupBy({ by: ['markedById', 'status'], where: { markedById: employeeId,
      batch: attendance, day: period.dates }, _count: true }) : null,
    learning ? tx.trainingEvaluation.groupBy({ by: ['evaluatorId'], where: { evaluatorId: employeeId,
      placement: { batch: learning }, evaluatedOn: period.dates }, _count: true }) : null,
    log ? tx.workLog.groupBy({ by: ['employeeId', 'status'], where: { AND: [log, { employeeId, trainingBatch: batch, workDate: period.dates,
      NOT: { correction: { is: { status: 'APPROVED' } } } }] }, _sum: { recordedSeconds: true } }) : null,
    task ? tx.task.groupBy({ by: ['assigneeId'], where: { AND: [task, { assigneeId: employeeId, trainingBatch: batch }] },
      _count: true }) : null,
  ]);
  return { points: staff.flatMap(row => {
    const id = row.employeeId, name = names.find(person => person.id === id)?.name ?? 'Employee';
    const attendanceRows = marked?.filter(row => row.markedById === id) ?? [];
    const attendanceCount = attendanceRows.reduce((sum, entry) => sum + entry._count, 0);
    return points({
      [name + ' / Active batch assignments']: row._count,
      [name + ' / Scheduled upcoming sessions']: upcoming.find(row => row.employeeId === id)?._count ?? 0,
      [name + ' / Completed sessions']: sessions.find(row => row.employeeId === id)?._count ?? 0,
      [name + ' / Attendance marks entered']: marked ? attendanceCount : null,
      [name + ' / Evaluations recorded']: evaluated ? evaluated.find(row => row.evaluatorId === id)?._count ?? 0 : null,
      [name + ' / Linked tasks']: assigned ? assigned.find(row => row.assigneeId === id)?._count ?? 0 : null,
      [name + ' / Recorded hours']: logged ? hrs(logged.filter(row => row.employeeId === id)
        .reduce((sum, row) => sum + (row._sum.recordedSeconds ?? 0), 0)) : null,
      [name + ' / Approved hours']: logged ? hrs(logged.find(row => row.employeeId === id && row.status === 'APPROVED')?._sum.recordedSeconds) : null,
    }).map((point, index) => ({ ...point, filter: {
      employee: id, part: ['ASSIGNMENTS', 'UPCOMING', 'SESSIONS', 'ATTENDANCE', 'EVALUATIONS', 'TASKS', 'RECORDED_WORK', 'APPROVED_WORK'][index],
    } }));
  }), note: 'Shows up to 20 active staff assignments. Sessions, attendance marks, evaluations and work hours use the selected period.' };
}

export async function currentEligibility(c: WidgetContext, batch: Prisma.TrainingBatchWhereInput, progress: TrainingProgressService) {
  const [recorded, current] = await Promise.all([
    c.tx.trainingEnrollment.count({ where: recordedEligibility(batch) }),
    liveEligibility(c, batch, progress),
  ]);
  return { points: eligibilityPoints(recorded, current),
    note: 'Live review eligibility applies the Training progress workflow within the authorized active placement cohort.' };
}

const recordedEligibility = (batch: Prisma.TrainingBatchWhereInput) => ({
  certificateEligible: true, completedOn: { not: null }, placements: { some: { batch } },
});

function eligibilityPoints(recorded: number, current: { active: number; eligible: number }) {
  return [
    { label: 'Recorded certificate eligibility', value: recorded, filter: recorded ? { part: 'CERTIFICATE' } : undefined },
    { label: 'Active placements', value: current.active },
    { label: 'Active placements ready for review', value: current.eligible, filter: current.eligible ? { part: 'READY' } : undefined },
  ];
}

async function liveEligibility(c: Pick<WidgetContext, 'tx' | 'actor'>, batch: Prisma.TrainingBatchWhereInput,
  progress: TrainingProgressService, paging?: Pick<ReportContext, 'filters' | 'skip' | 'size'>) {
  const rows = [];
  let active = 0, eligible = 0, total = 0;
  for await (const page of progress.activePortfolio(c.tx, c.actor, batch)) {
    for (const item of page) {
      active++;
      if (item.eligible) eligible++;
      if (paging?.filters.part === 'READY' && !item.eligible) continue;
      if (paging && total >= paging.skip && rows.length < paging.size) rows.push({
        Placement: item.placementId, Batch: item.batchId, 'Ready for review': item.eligible ? 'Yes' : 'No',
        Requirements: item.unmet.join(', '),
      });
      total++;
    }
  }
  return { active, eligible, total, rows };
}

export async function eligibilityReport(c: ReportContext, progress: TrainingProgressService) {
  const batch = await batches(c);
  const where = recordedEligibility(batch);
  const [recorded, current] = await Promise.all([
    c.tx.trainingEnrollment.count({ where }),
    liveEligibility(c, batch, progress, c.filters.part === 'CERTIFICATE' ? undefined : c),
  ]);
  const summary = eligibilityPoints(recorded, current).map(({ filter: _filter, ...point }) => point);
  if (c.filters.part === 'CERTIFICATE') {
    const rows = await c.tx.trainingEnrollment.findMany({ where, skip: c.skip, take: c.size, orderBy: { id: 'asc' },
      select: { id: true, completedOn: true, result: true } });
    return { total: recorded, summary, rows: rows.map(row => ({ Enrollment: row.id,
      Completed: row.completedOn?.toISOString().slice(0, 10) ?? null, Result: row.result })) };
  }
  return { total: current.total, rows: current.rows, summary };
}
