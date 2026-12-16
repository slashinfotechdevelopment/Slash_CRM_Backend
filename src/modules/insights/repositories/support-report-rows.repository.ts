import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import type { Report } from '../types/insight-contract.types';
import { hrs, iso, type ReportContext } from '../utils/insight-query.util';
import { supportAgeLabels, supportAgeScope, supportWorkLabels, supportWorkScopes, tickets } from './support-metrics.repository';

const open = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'ON_HOLD'] as const;
const closed = ['RESOLVED', 'CLOSED', 'REOPENED', 'CANCELLED'] as const;
const events = { response: 'EMPLOYEE_REPLIED', resolution: 'RESOLVED', reopen: 'REOPENED' } as const;

export async function supportRows(c: ReportContext): Promise<Report> {
  const source = await tickets(c, c.exporting);
  const measure = c.measure ?? 'overview';
  const part = c.filters.part;
  if (part && !(measure === 'age' && part in supportAgeLabels || measure === 'links' && part in supportWorkLabels))
    throw new BadRequestException('This Support report does not use the selected contributor filter.');
  const where: Prisma.SupportTicketWhereInput = { AND: [source, {
    createdAt: c.activity === false ? undefined : c.period.timestamps,
    status: measure === 'open' ? { in: [...open] } : measure === 'closed' ? { in: [...closed] }
      : undefined,
    assigneeId: measure === 'unassigned' ? null : undefined,
    clientId: measure === 'clients' ? { not: null } : undefined,
  }, measure === 'age' ? supportAgeScope(c.period.now, c.filters.part) : {}] };
  if (measure === 'links') return linkedReport(c, where);
  if (measure === 'response' || measure === 'resolution' || measure === 'reopen') return eventsReport(c, where, measure);
  const [rows, total] = await Promise.all([
    c.tx.supportTicket.findMany({ where, skip: c.skip, take: c.size, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { number: true, status: true, createdAt: true, firstResponseAt: true, resolvedAt: true,
        category: { select: { name: true } }, priority: { select: { name: true } },
        department: { select: { name: true } }, assignee: { select: { name: true } },
        client: measure === 'clients' ? { select: { displayName: true } } : false,
        _count: { select: { events: { where: { kind: 'REOPENED' } } } },
      } }),
    c.tx.supportTicket.count({ where }),
  ]);
  return { total, rows: rows.map(row => ({
    Ticket: row.number, Status: row.status, Created: iso(row.createdAt), 'First public response': iso(row.firstResponseAt),
    Resolved: iso(row.resolvedAt), 'Reopen cycles': row._count.events,
    ...(measure === 'distribution' ? { Category: row.category.name, Priority: row.priority.name } : {}),
    ...(measure === 'workload' ? { Department: row.department?.name ?? null, Employee: row.assignee?.name ?? null } : {}),
    ...(measure === 'clients' ? { Client: row.client?.displayName ?? null } : {}),
  })) };
}

async function eventsReport(c: ReportContext, ticket: Prisma.SupportTicketWhereInput, metric: keyof typeof events): Promise<Report> {
  const where = { ticket, kind: events[metric], elapsedMs: metric === 'reopen' ? undefined : { not: null } };
  const [rows, stats] = await Promise.all([
    c.tx.supportEvent.findMany({ where, skip: c.skip, take: c.size, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { createdAt: true, elapsedMs: true, ticket: { select: { number: true } } } }),
    c.tx.supportEvent.aggregate({ where, _count: true, _avg: { elapsedMs: true } }),
  ]);
  return { total: stats._count, rows: rows.map(row => ({ Ticket: row.ticket.number, Event: iso(row.createdAt),
    'Elapsed hours': row.elapsedMs == null ? null : (Number(row.elapsedMs) / 3600000).toFixed(2) })),
    summary: metric === 'reopen' ? [{ label: 'Reopened cycles', value: stats._count }]
      : [{ label: 'Average elapsed hours', value: stats._avg.elapsedMs == null ? null : (stats._avg.elapsedMs / 3600000).toFixed(2) }],
  };
}

async function linkedReport(c: ReportContext, where: Prisma.SupportTicketWhereInput): Promise<Report> {
  const { tx } = c;
  const scopes = await supportWorkScopes(c, where);
  const part = c.filters.part;
  const task = !part || part === 'TASKS' ? scopes.task : null;
  const log = part === 'TASKS' ? null : part === 'APPROVED' && scopes.log
    ? { AND: [scopes.log, { status: 'APPROVED' as const }] } : scopes.log;
  const [taskCount, logged, approved] = await Promise.all([
    task ? tx.task.count({ where: task }) : 0,
    log ? tx.workLog.aggregate({ where: log, _count: true, _sum: { recordedSeconds: true } }) : null,
    log ? tx.workLog.aggregate({ where: { AND: [log, { status: 'APPROVED' }] }, _sum: { recordedSeconds: true } }) : null,
  ]);
  const taskRows = task && c.skip < taskCount ? await tx.task.findMany({ where: task, skip: c.skip, take: c.size,
    orderBy: { id: 'asc' }, select: { taskCode: true, status: true, supportLink: { select: { ticket: { select: { number: true } } } } } }) : [];
  const logRows = log && taskRows.length < c.size ? await tx.workLog.findMany({ where: log,
    skip: Math.max(0, c.skip - taskCount), take: c.size - taskRows.length, orderBy: { id: 'asc' },
    select: { id: true, status: true, recordedSeconds: true,
      task: { select: { supportLink: { select: { ticket: { select: { number: true } } } } } } },
  }) : [];
  return { total: taskCount + (logged?._count ?? 0), rows: [
    ...taskRows.map(row => ({ Record: row.taskCode, Ticket: row.supportLink?.ticket.number ?? null,
      Type: 'Task', Status: row.status, 'Recorded hours': null })),
    ...logRows.map(row => ({ Record: row.id, Ticket: row.task?.supportLink?.ticket.number ?? null,
      Type: 'Work Log', Status: row.status, 'Recorded hours': hrs(row.recordedSeconds) })),
  ], summary: [
    { label: 'Linked Tasks', value: task ? taskCount : null }, { label: 'Linked Work Logs', value: logged?._count ?? null },
    { label: 'Recorded hours', value: logged ? hrs(logged._sum.recordedSeconds) : null },
    { label: 'Approved hours', value: approved ? hrs(approved._sum.recordedSeconds) : null },
  ] };
}
