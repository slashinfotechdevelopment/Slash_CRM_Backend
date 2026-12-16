import { ForbiddenException } from '@nestjs/common';
import { type Prisma } from '../../../generated/prisma/client';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { executionPermissions } from '../../projects/constants/execution-permissions.constants';
import { terminalProjects } from '../../projects/services/project-access.service';
import { optionalScope } from '../services/insight-access.service';
import { points, type Report, type Row } from '../types/insight-contract.types';
import { date, hrs, type QueryContext, type ReportContext } from '../utils/insight-query.util';
import { projects, tasks, work } from './execution-scope.repository';

export const projectRiskLabels = {
  OVERDUE_PROJECTS: 'Overdue projects', OVERDUE_MILESTONES: 'Overdue milestones', OVERDUE_TASKS: 'Overdue tasks',
  BLOCKED_MILESTONES: 'Blocked milestones', INCOMPLETE_COSTS: 'Approved Work Logs with incomplete costs',
  UNBILLED_MILESTONES: 'Completed milestones awaiting an issued bill',
} as const;

type Risk = keyof typeof projectRiskLabels;
type Result = { total: number | null; rows: Row[] };
type Paging = { skip: number; take: number };
const noAccess: Result = { total: null, rows: [] };
const orderBy = { id: 'asc' as const };
const activeScope = (scope: Prisma.ProjectWhereInput) => ({ AND: [scope, { status: { notIn: terminalProjects } }] });
const strictWork: Prisma.WorkLogWhereInput = { NOT: { correction: { is: { status: 'APPROVED' } } } };

async function projectRisk(c: QueryContext, base: Prisma.ProjectWhereInput, kind: Risk, page?: Paging): Promise<Result> {
  const { tx, period, grants } = c;
  const active = activeScope(base);
  if (kind === 'OVERDUE_PROJECTS') {
    const where = { AND: [active, { plannedEnd: { lt: period.today } }] };
    const [total, entries] = await Promise.all([
      tx.project.count({ where }),
      page ? tx.project.findMany({ where, ...page, orderBy, select: { name: true, status: true, plannedEnd: true } }) : [],
    ]);
    return { total, rows: entries.map(row => ({ Record: row.name, Status: row.status, Due: date(row.plannedEnd) })) };
  }
  if (kind === 'OVERDUE_TASKS') {
    const scope = grants.can('tasks.view') ? await optionalScope(tasks({ ...c, filters: {} })) : null;
    if (!scope) return noAccess;
    const where: Prisma.TaskWhereInput = { AND: [scope, { project: active,
      dueDate: { lt: period.today }, status: { notIn: ['COMPLETED', 'CANCELLED'] } }] };
    const [total, entries] = await Promise.all([
      tx.task.count({ where }),
      page ? tx.task.findMany({ where, ...page, orderBy, select: { taskCode: true, status: true, dueDate: true } }) : [],
    ]);
    return { total, rows: entries.map(row => ({ Record: row.taskCode, Status: row.status, Due: date(row.dueDate) })) };
  }
  if (kind === 'INCOMPLETE_COSTS') return incompleteCosts(c, page);
  if (kind === 'UNBILLED_MILESTONES') return unbilled(c, base, page);
  const where = kind === 'BLOCKED_MILESTONES' ? { project: active, status: 'BLOCKED' }
    : { project: active, plannedEnd: { lt: period.today }, status: { notIn: ['COMPLETED', 'CANCELLED'] } };
  const [total, entries] = await Promise.all([
    tx.projectMilestone.count({ where }),
    page ? tx.projectMilestone.findMany({ where, ...page, orderBy, select: { name: true, status: true,
      plannedEnd: true, project: { select: { name: true } } } }) : [],
  ]);
  return { total, rows: entries.map(row => ({ Project: row.project.name, Record: row.name, Status: row.status, Due: date(row.plannedEnd) })) };
}

async function incompleteCosts(c: QueryContext, page?: Paging): Promise<Result> {
  const { tx, grants } = c;
  const scope = grants.can(executionPermissions.costing) && grants.can('work_logs.view')
    ? await optionalScope(projects(c, executionPermissions.costing)) : null;
  if (!scope) return noAccess;
  const log = await optionalScope(work({ ...c, filters: {} }));
  if (!log) return noAccess;
  let after: string | undefined, total = 0;
  const rows: Row[] = [];
  for (;;) {
    const entries = await tx.workLog.findMany({ where: { AND: [log, strictWork, {
      status: 'APPROVED', project: scope, id: { gt: after },
    }] }, orderBy, take: 300, select: { id: true, costSnapshot: true, workDate: true,
      project: { select: { name: true } } } });
    for (const row of entries) {
      if (record(row.costSnapshot).state === 'COSTED') continue;
      if (page && total >= page.skip && rows.length < page.take)
        rows.push({ Project: row.project?.name ?? null, Record: row.id, Date: date(row.workDate) });
      total++;
    }
    if (entries.length < 300) return { total, rows };
    after = entries[entries.length - 1].id;
  }
}

async function unbilled(c: QueryContext, base: Prisma.ProjectWhereInput, page?: Paging): Promise<Result> {
  const { tx, grants } = c;
  if (![ 'billing.view', 'billing.reports', 'clients.view' ].every(code => grants.scope(code) === 'ALL')) return noAccess;
  const authorized = await optionalScope(c.access.invoice(tx, c.actor));
  if (!authorized) return noAccess;
  if ('exporting' in c && c.exporting && grants.scope('billing.export') !== 'ALL')
    throw new ForbiddenException('Export permission must cover unbilled milestones.');
  const [documents, schedules] = await Promise.all([
    tx.billingInvoice.findMany({ where: { AND: [authorized, { kind: { in: ['INVOICE', 'BILL_OF_SUPPLY'] },
      method: 'MILESTONE', status: { in: ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'ISSUED'] },
    }] }, select: { financial: true, status: true } }),
    tx.billingSchedule.findMany({ where: { status: { in: ['ACTIVE', 'PAUSED'] }, occurrences: { some: { invoiceId: null } } },
      select: { configuration: true } }),
  ]);
  const issued = new Set<string>();
  const waiting = new Set<string>();
  for (const row of documents) {
    const id = string(record(record(row.financial).milestone).id);
    if (id) (row.status === 'ISSUED' ? issued : waiting).add(id);
  }
  for (const row of schedules) {
    const id = string(record(row.configuration).milestoneId);
    if (id) waiting.add(id);
  }
  const id = { in: [...waiting].filter(key => !issued.has(key)) };
  const where = { id, project: base, status: 'COMPLETED' };
  const [total, entries] = await Promise.all([
    tx.projectMilestone.count({ where }),
    page ? tx.projectMilestone.findMany({ where, ...page, orderBy, select: { name: true, project: { select: { name: true } } } }) : [],
  ]);
  return { total, rows: entries.map(row => ({ Project: row.project.name, Record: row.name, Status: 'Awaiting issued bill' })) };
}

export async function projectRiskPoints(c: QueryContext, base: Prisma.ProjectWhereInput) {
  const kinds = Object.keys(projectRiskLabels) as Risk[];
  return Promise.all(kinds.map(async part => ({
    label: projectRiskLabels[part], value: (await projectRisk(c, base, part)).total, filter: { part },
  })));
}

export async function projectRiskReport(c: ReportContext): Promise<Report> {
  const base = await projects(c);
  const kinds = c.filters.part ? [c.filters.part as Risk] : Object.keys(projectRiskLabels) as Risk[];
  let total = 0;
  const rows: Row[] = [];
  const labels: Report['summary'] = [];
  for (const kind of kinds) {
    const label = projectRiskLabels[kind];
    const take = c.size - rows.length;
    const r = await projectRisk(c, base, kind, take ? { skip: Math.max(c.skip - total, 0), take } : undefined);
    total += r.total ?? 0;
    labels.push({ label, value: r.total });
    rows.push(...r.rows.map(row => ({ Risk: label, Record: row.Record ?? null, Project: row.Project ?? null, Status: row.Status ?? null,
      Date: row.Due ?? row.Date ?? null })));
  }
  return { total, rows, summary: labels };
}

async function groupHours(c: QueryContext, project: Prisma.ProjectWhereInput) {
  const { tx } = c;
  const where = { AND: [await work({ ...c, filters: {} }), { project }, strictWork] };
  const [estimate, recorded] = await Promise.all([
    tx.project.aggregate({ where: project, _sum: { estimatedHours: true }, _count: { estimatedHours: true } }),
    tx.workLog.groupBy({ where, by: ['status'], _sum: { recordedSeconds: true } }),
  ]);
  return points(hourValues(estimate._sum.estimatedHours?.toFixed(2) ?? null, estimate._count.estimatedHours, recorded));
}

function hourValues(estimate: string | null, estimateCount: number, recorded: {
  status: string; _sum: { recordedSeconds: number | null };
}[]) {
  return {
    'Estimated hours': estimate, 'Projects with an estimate': estimateCount,
    'Recorded hours': hrs(recorded.reduce((sum, row) => sum + (row._sum.recordedSeconds ?? 0), 0)),
    'Approved hours': hrs(recorded.find(row => row.status === 'APPROVED')?._sum.recordedSeconds),
  };
}

export const projectHourPoints = groupHours;

export async function projectHoursReport(c: ReportContext): Promise<Report> {
  const { tx } = c;
  const base = await projects(c);
  const scope = await work({ ...c, filters: {} });
  const [total, entries, summary] = await Promise.all([
    tx.project.count({ where: base }),
    tx.project.findMany({ where: base, skip: c.skip, take: c.size, orderBy,
      select: { id: true, name: true, estimatedHours: true } }),
    groupHours(c, base),
  ]);
  const page = await tx.workLog.groupBy({ by: ['projectId', 'status'], _sum: { recordedSeconds: true },
    where: { AND: [scope, strictWork, { projectId: { in: entries.map(row => row.id) } }] } });
  const groups = new Map<string | null, typeof page>();
  for (const row of page) {
    const current = groups.get(row.projectId) ?? [];
    current.push(row);
    groups.set(row.projectId, current);
  }
  return { total, summary, rows: entries.map(row => ({ Project: row.name,
    ...hourValues(row.estimatedHours?.toFixed(2) ?? null, row.estimatedHours === null ? 0 : 1, groups.get(row.id) ?? []),
  })) };
}
