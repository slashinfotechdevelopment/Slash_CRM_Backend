import { ForbiddenException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import type { PaymentReportsService } from '../../payments/services/payment-reports.service';
import { deliveryTotals, visibleDeliveries } from './notification-report-scan.repository';
import { terminalProjects } from '../../projects/services/project-access.service';
import { optionalScope } from '../services/insight-access.service';
import type { Report, Row } from '../types/insight-contract.types';
import { date, iso, type QueryContext, type ReportContext, type WidgetContext } from '../utils/insight-query.util';
import { projects, tasks } from './execution-scope.repository';
import { insightAging } from '../utils/insight-aging.util';
import { tickets } from './support-metrics.repository';
import { attendance } from './workforce-scope.repository';

export const managementExceptionLabels = {
  PROJECTS: 'Overdue projects', TASKS: 'Overdue tasks', MILESTONES: 'Overdue milestones',
  INVOICES: 'Overdue invoices', DELIVERIES: 'Failed notifications in period',
  TICKETS: 'Open unassigned tickets older than seven days', CHECKOUTS: 'Attendance sessions open past shift end',
} as const;
type Exception = keyof typeof managementExceptionLabels;
type Rows = { count: number | null; rows: Row[] };
type Paging = { take: number; skip: number };
const hidden: Rows = { count: null, rows: [] };
const orderBy = { id: 'asc' as const };

async function exception(c: QueryContext, finance: PaymentReportsService, kind: Exception, page?: Paging, exporting = false): Promise<Rows> {
  const { tx, period, grants } = c;
  if (kind === 'PROJECTS' || kind === 'MILESTONES') {
    const scope = grants.can('execution_projects.view') ? await optionalScope(projects(c)) : null;
    if (!scope) return hidden;
    const project = { AND: [scope, { status: { notIn: terminalProjects } }] };
    const plannedEnd = { lt: period.today };
    if (kind === 'PROJECTS') {
      const where = { AND: [project, { plannedEnd }] };
      const [count, rows] = await Promise.all([tx.project.count({ where }),
        page ? tx.project.findMany({ where, ...page, orderBy, select: { name: true, status: true, plannedEnd: true } }) : []]);
      return { count, rows: rows.map(row => ({ Record: row.name, Status: row.status, Date: date(row.plannedEnd) })) };
    }
    const where = { project, plannedEnd, status: { notIn: ['COMPLETED', 'CANCELLED'] } };
    const [count, rows] = await Promise.all([tx.projectMilestone.count({ where }),
      page ? tx.projectMilestone.findMany({ where, ...page, orderBy, select: { name: true, status: true, plannedEnd: true } }) : []]);
    return { count, rows: rows.map(row => ({ Record: row.name, Status: row.status, Date: date(row.plannedEnd) })) };
  }
  if (kind === 'TASKS') {
    const scope = grants.can('tasks.view') ? await optionalScope(tasks(c)) : null;
    if (!scope) return hidden;
    const where: Prisma.TaskWhereInput = { AND: [scope, { status: { notIn: ['COMPLETED', 'CANCELLED'] }, dueDate: { lt: period.today } }] };
    const [count, rows] = await Promise.all([tx.task.count({ where }),
      page ? tx.task.findMany({ where, ...page, orderBy, select: { taskCode: true, status: true, dueDate: true } }) : []]);
    return { count, rows: rows.map(row => ({ Record: row.taskCode, Status: row.status, Date: date(row.dueDate) })) };
  }
  if (kind === 'TICKETS') {
    const scope = grants.can('support_tickets.view') && grants.can('support_tickets.reports') ? await optionalScope(tickets(c, exporting)) : null;
    if (!scope) return hidden;
    const where: Prisma.SupportTicketWhereInput = { AND: [scope, { assigneeId: null,
      status: { notIn: ['RESOLVED', 'CLOSED', 'CANCELLED'] }, createdAt: { lt: new Date(+period.now - 7 * 86400000) },
    }] };
    const [count, rows] = await Promise.all([tx.supportTicket.count({ where }),
      page ? tx.supportTicket.findMany({ where, ...page, orderBy, select: { number: true, status: true, createdAt: true } }) : []]);
    return { count, rows: rows.map(row => ({ Record: row.number, Status: row.status, Date: iso(row.createdAt) })) };
  }
  if (kind === 'CHECKOUTS') {
    const scope = grants.can('attendance.view') ? await optionalScope(attendance(c)) : null;
    if (!scope) return hidden;
    const where: Prisma.AttendanceRecordWhereInput = { AND: [scope, { shiftEndTimeSnapshot: { lt: period.now },
      sessions: { some: { status: 'ACTIVE', checkInAt: { not: null }, checkOutAt: null } },
    }] };
    const [count, rows] = await Promise.all([tx.attendanceRecord.count({ where }),
      page ? tx.attendanceRecord.findMany({ where, ...page, orderBy, select: {
        id: true, status: true, attendanceDate: true, user: { select: { userCode: true } },
      } }) : []]);
    return { count, rows: rows.map(row => ({ Record: row.user.userCode, Status: row.status, Date: date(row.attendanceDate) })) };
  }
  if (kind === 'INVOICES') {
    if (!['payments.view', 'payments.reports', 'clients.view'].every(grants.can)) return hidden;
    const aging = await optionalScope(insightAging(c, finance, undefined, exporting));
    if (!aging) return hidden;
    const late = aging.items.filter(row => row.daysPastDue > 0);
    return { count: late.length, rows: page ? late.slice(page.skip, page.skip + page.take)
      .map(row => ({ Record: row.number, Status: 'Overdue', Date: row.dueOn })) : [] };
  }
  if (grants.scope('notification_center.history') !== 'ALL') return hidden;
  const filtered = { ...c, filters: { status: 'FAILED' } };
  if (!page) return { count: (await deliveryTotals(filtered, period.timestamps)).count, rows: [] };
  const rows: Row[] = [];
  let count = 0;
  for await (const batch of visibleDeliveries(filtered, period.timestamps)) {
    for (const row of batch) {
      if (count >= page.skip && rows.length < page.take)
        rows.push({ Record: row.eventType, Status: row.state, Date: iso(row.eventAt) });
      count++;
    }
  }
  return { count, rows };
}

const kinds = Object.keys(managementExceptionLabels) as Exception[];

export async function managementExceptions(c: WidgetContext, finance: PaymentReportsService) {
  const points = await Promise.all(kinds.map(async part => ({
    label: managementExceptionLabels[part], value: (await exception(c, finance, part)).count,
    report: 'management-exceptions', filter: { part },
  })));
  return { points, links: [] };
}

export async function managementExceptionReport(c: ReportContext, finance: PaymentReportsService): Promise<Report> {
  const rows: Row[] = [], summary: NonNullable<Report['summary']> = [];
  let total = 0;
  for (const kind of c.filters.part ? [c.filters.part as Exception] : kinds) {
    const take = c.size - rows.length;
    const page = take ? { skip: Math.max(c.skip - total, 0), take } : undefined;
    const result = await exception(c, finance, kind, page, c.exporting);
    if (c.exporting && result.count !== (await exception(c, finance, kind)).count) {
      throw new ForbiddenException('Export permission must cover all matching exception records.');
    }
    const label = managementExceptionLabels[kind];
    total += result.count ?? 0;
    summary.push({ label, value: result.count });
    rows.push(...result.rows.map(row => ({ Exception: label, ...row })));
  }
  return { total, rows, summary };
}
