import { ForbiddenException } from '@nestjs/common';
import { points, type Report } from '../types/insight-contract.types';
import { date, hrs, type QueryContext, type ReportContext } from '../utils/insight-query.util';
import { batches, tasks, work } from './execution-scope.repository';

export async function linkedTrainingTasks(c: QueryContext, batch: Awaited<ReturnType<typeof batches>>) {
  return { AND: [await tasks({ ...c, filters: {} }), { trainingBatch: batch }] };
}

export async function linkedTrainingLogs(c: QueryContext, batch: Awaited<ReturnType<typeof batches>>) {
  return { AND: [await work({ ...c, filters: {} }), { trainingBatch: batch, workDate: c.period.dates,
    NOT: { correction: { is: { status: 'APPROVED' as const } } } }] };
}

export async function trainingWorkReport(c: ReportContext): Promise<Report> {
  const { tx, grants } = c;
  const batch = await batches(c);
  const page = { skip: c.skip, take: c.size, orderBy: { id: 'asc' as const } };
  if (c.filters.part === 'TASKS' || !c.filters.part && !grants.can('work_logs.view')) {
    if (!grants.can('tasks.view')) throw new ForbiddenException('Linked Training tasks are unavailable.');
    const where = await linkedTrainingTasks(c, batch);
    const [total, rows] = await Promise.all([
      tx.task.count({ where }),
      tx.task.findMany({ where, ...page, select: { taskCode: true, title: true, status: true,
        trainingBatch: { select: { code: true } } } }),
    ]);
    return { total, rows: rows.map(row => ({ Task: row.taskCode, Title: row.title, Status: row.status,
      Batch: row.trainingBatch?.code ?? null })) };
  }
  if (!grants.can('work_logs.view')) throw new ForbiddenException('Linked Training Work Logs are unavailable.');
  const where = { AND: [await linkedTrainingLogs(c, batch), { status: c.filters.part === 'APPROVED' ? 'APPROVED' as const : undefined }] };
  const [totals, rows] = await Promise.all([
    tx.workLog.aggregate({ where, _count: true, _sum: { recordedSeconds: true } }),
    tx.workLog.findMany({ where, ...page, select: { id: true, workDate: true, status: true, recordedSeconds: true,
      trainingBatch: { select: { code: true } } } }),
  ]);
  return { total: totals._count, summary: points({ Hours: hrs(totals._sum.recordedSeconds) }),
    rows: rows.map(row => ({ Record: row.id, Date: date(row.workDate), Status: row.status,
      Batch: row.trainingBatch?.code ?? null, Hours: hrs(row.recordedSeconds) })) };
}
