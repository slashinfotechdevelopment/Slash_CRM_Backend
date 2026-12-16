import { ForbiddenException } from '@nestjs/common';
import { active } from '../../clients/services/client-access.service';
import { trainingPermissions as p } from '../../training/constants/training-permissions.constants';
import { optionalScope } from '../services/insight-access.service';
import type { Report } from '../types/insight-contract.types';
import { date, hrs, iso, type ReportContext } from '../utils/insight-query.util';
import { batches, tasks, work } from './execution-scope.repository';

export async function trainingStaffReport(c: ReportContext): Promise<Report> {
  const { tx, filters, grants, period } = c;
  const kind = c.measure === 'mentors' || c.training === 'internships' ? 'INTERNSHIP' : 'COURSE';
  const where = await batches(c, kind);
  const staff = { activeSlot: 1, employee: active, batch: where, employeeId: filters.employee };
  const part = filters.part ?? 'ASSIGNMENTS';
  if (!filters.employee && part !== 'ASSIGNMENTS')
    throw new ForbiddenException('Select an authorized trainer or mentor for contributing records.');
  const id = { employeeId: filters.employee };
  const page = { skip: c.skip, take: c.size };
  if (part === 'SESSIONS' || part === 'UPCOMING') {
    const filter = { ...id, session: { batch: where, startsAt: part === 'UPCOMING' ? { gte: period.now } : period.timestamps,
      status: part === 'UPCOMING' ? 'SCHEDULED' as const : 'COMPLETED' as const } };
    const [rows, total] = await Promise.all([
      tx.trainingSessionTrainer.findMany({ where: filter, ...page, orderBy: { sessionId: 'asc' }, select: {
        session: { select: { title: true, status: true, startsAt: true, batch: { select: { code: true } } } },
      } }), tx.trainingSessionTrainer.count({ where: filter }),
    ]);
    return { total, rows: rows.map(({ session }) => ({ Batch: session.batch.code, Session: session.title,
      Date: iso(session.startsAt), Status: session.status })) };
  }
  if (part === 'ATTENDANCE') {
    const filter = { markedById: filters.employee, day: period.dates, batch: await batches(c, kind, p.attendance) };
    const [rows, total] = await Promise.all([
      tx.trainingAttendance.findMany({ where: filter, ...page, orderBy: { id: 'asc' },
        select: { day: true, status: true, batch: { select: { code: true } } } }),
      tx.trainingAttendance.count({ where: filter }),
    ]);
    return { total, rows: rows.map(row => ({ Batch: row.batch.code, Date: date(row.day), Status: row.status })) };
  }
  if (part === 'EVALUATIONS') {
    const filter = { evaluatorId: filters.employee, evaluatedOn: period.dates, placement: { batch: await batches(c, kind, p.learning) } };
    const [rows, total] = await Promise.all([
      tx.trainingEvaluation.findMany({ where: filter, ...page, orderBy: { id: 'asc' },
        select: { evaluatedOn: true, assessment: { select: { title: true } }, grade: true } }),
      tx.trainingEvaluation.count({ where: filter }),
    ]);
    return { total, rows: rows.map(row => ({ Assessment: row.assessment.title, Date: date(row.evaluatedOn), Grade: row.grade })) };
  }
  if (part === 'TASKS') {
    const scope = grants.can('tasks.view') ? await optionalScope(tasks({ ...c, filters: {} })) : null;
    if (!scope) return { total: 0, rows: [] };
    const filter = { AND: [scope, { assigneeId: filters.employee, trainingBatch: where }] };
    const [rows, total] = await Promise.all([
      tx.task.findMany({ where: filter, ...page, orderBy: { id: 'asc' },
        select: { taskCode: true, title: true, status: true } }),
      tx.task.count({ where: filter }),
    ]);
    return { total, rows: rows.map(row => ({ Task: row.taskCode, Title: row.title, Status: row.status })) };
  }
  if (part === 'RECORDED_WORK' || part === 'APPROVED_WORK') {
    const scope = grants.can('work_logs.view') ? await optionalScope(work({ ...c, filters: {} })) : null;
    if (!scope) return { total: 0, rows: [] };
    const filter = { AND: [scope, { ...id, trainingBatch: where, workDate: c.period.dates,
      status: part === 'APPROVED_WORK' ? 'APPROVED' as const : undefined,
      NOT: { correction: { is: { status: 'APPROVED' as const } } } }] };
    const [rows, total] = await Promise.all([
      tx.workLog.findMany({ where: filter, ...page, orderBy: { id: 'asc' },
        select: { workDate: true, recordedSeconds: true, status: true } }),
      tx.workLog.aggregate({ where: filter, _count: true, _sum: { recordedSeconds: true } }),
    ]);
    return { total: total._count, rows: rows.map(row => ({ Date: date(row.workDate), Hours: hrs(row.recordedSeconds), Status: row.status })),
      summary: [{ label: 'Work Log hours', value: hrs(total._sum.recordedSeconds) }] };
  }
  const [rows, total] = await Promise.all([
    tx.trainingTrainer.findMany({ where: staff, ...page, orderBy: { id: 'asc' },
      select: { employee: { select: { name: true } }, batch: { select: { code: true, name: true } } } }),
    tx.trainingTrainer.count({ where: staff }),
  ]);
  return { total, rows: rows.map(row => ({ Employee: row.employee.name, Batch: row.batch.code, Name: row.batch.name })) };
}
