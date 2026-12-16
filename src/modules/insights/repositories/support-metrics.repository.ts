import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { SupportStatus } from '../../../generated/prisma/enums';
import { supportPermissions as p } from '../../support/constants/support-permissions.constants';
import { SupportReadsService } from '../../support/services/support-reads.service';
import { optionalScope } from '../services/insight-access.service';
import { distribution, points } from '../types/insight-contract.types';
import { countTrend, hrs, status, wants, type Metrics, type QueryContext, type WidgetContext } from '../utils/insight-query.util';
import { tasks, work } from './execution-scope.repository';
import { clients as clientScope } from './sales-scope.repository';

export async function tickets(c: QueryContext, exporting = false): Promise<Prisma.SupportTicketWhereInput> {
  const { tx, actor, access, filters: f, personal } = c;
  return { AND: [await access.support.where(tx, actor, personal ? p.view : p.reports),
    exporting ? await access.support.where(tx, actor, p.export) : {},
    { status: status(f.status, SupportStatus), clientId: f.client, departmentId: f.department,
      assigneeId: personal ? actor.sub : f.employee, categoryId: f.supportCategory, priorityId: f.priority }] };
}

@Injectable()
export class SupportMetricsRepository {
  constructor(private readonly reads: SupportReadsService) {}

  async run(c: WidgetContext): Promise<Metrics> {
    const where = await tickets(c);
    const { tx, period } = c, result: Metrics = {};
    if (c.personal) {
      const group = await tx.supportTicket.groupBy({ by: ['status'], where, _count: true });
      return { personal: { points: distribution(group, row => row.status),
        links: [{ label: 'My Tickets', path: '/support/my-tickets' }] } };
    }
    const current = { AND: [where, { createdAt: period.timestamps }] };
    const resultStatus = await this.reads.summarize(tx, current);
    const priorScope = { AND: [where, { createdAt: period.previousTimestamps }] };
    const compare = wants(c, 'response', 'resolution', 'reopen');
    const prior = compare ? await this.reads.summarize(tx, priorScope) : null;
    const priorCount = prior?.total ?? await tx.supportTicket.count({ where: priorScope });
    const states = Object.entries(resultStatus.status);
    result.overview = { points: points({ 'Tickets created': resultStatus.total }), previous: points({ 'Tickets created': priorCount }) };
    if (wants(c, 'trend')) result.trend = { points: await countTrend(period, createdAt => tx.supportTicket.count({ where: { AND: [where, { createdAt }] } })) };
    result.open = { points: states.filter(([key]) => ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'ON_HOLD'].includes(key))
      .map(([label, value]) => ({ label, value, filter: { status: label } })) };
    result.closed = { points: states.filter(([key]) => ['RESOLVED', 'CLOSED', 'REOPENED', 'CANCELLED'].includes(key))
      .map(([label, value]) => ({ label, value, filter: { status: label } })) };
    result.workload = { points: [...resultStatus.departments.slice(0, 20).map(row => ({
      label: 'Department / ' + row.name, value: row.count, filter: row.id ? { department: row.id } : undefined,
    })), ...resultStatus.assignees.slice(0, 20).map(row => ({
      label: 'Employee / ' + row.name, value: row.count, filter: row.id ? { employee: row.id } : undefined,
    }))] };
    result.unassigned = { points: points({ Unassigned: resultStatus.unassigned }),
      links: [{ label: 'Unassigned Queue', path: '/support/unassigned' }] };
    const hours = (value: number | null) => value == null ? null : (value / 3600000).toFixed(2);
    result.response = { points: points({ 'Average hours': hours(resultStatus.firstResponse.averageMs),
      'Measured responses': resultStatus.firstResponse.count }),
      previous: prior ? points({ 'Average hours': hours(prior.firstResponse.averageMs), 'Measured responses': prior.firstResponse.count }) : undefined };
    result.resolution = { points: points({ 'Average hours': hours(resultStatus.resolution.averageMs),
      'Measured cycles': resultStatus.resolution.cycles }),
      previous: prior ? points({ 'Average hours': hours(prior.resolution.averageMs), 'Measured cycles': prior.resolution.cycles }) : undefined };
    result.reopen = { points: points({ 'Reopened cycles': resultStatus.reopenedCycles }),
      previous: prior ? points({ 'Reopened cycles': prior.reopenedCycles }) : undefined };
    if (wants(c, 'distribution')) {
      const categories = await tx.supportCategory.findMany({ where: { categoryTickets: { some: current } }, select: {
        id: true, name: true, _count: { select: { categoryTickets: { where: current } } },
      }, orderBy: { name: 'asc' }, take: 25 });
      result.distribution = { points: [...resultStatus.priorities.slice(0, 20).map(row => ({ label: row.name, value: row.count, filter: row.id ? { priority: row.id } : undefined })),
        ...categories.map(row => ({ label: row.name, value: row._count.categoryTickets, filter: { supportCategory: row.id } }))] };
    }
    if (wants(c, 'age')) {
      const age = await Promise.all(Object.entries(supportAgeLabels).map(async ([part, label]) => ({
        label, value: await tx.supportTicket.count({ where: { AND: [where, supportAgeScope(period.now, part)] } }),
        filter: { part },
      })));
      result.age = { points: age };
    }
    if (wants(c, 'clients')) result.clients = await this.clientStatistics(c, current);
    if (wants(c, 'links')) result.links = await this.linkedWork(c, current);
    return result;
  }

  private async clientStatistics(c: WidgetContext, current: Prisma.SupportTicketWhereInput) {
    const scope = c.grants.can('clients.view') ? await optionalScope(clientScope(c)) : null;
    if (!scope) return { points: [], note: 'Client reporting requires access to client records.' };
    const { tx } = c;
    const group = await tx.supportTicket.groupBy({
      by: ['clientId'], where: { AND: [current, { clientId: { not: null }, client: { is: scope } }] },
      _count: true, orderBy: [{ _count: { clientId: 'desc' } }, { clientId: 'asc' }], take: 20,
    });
    const clients = await tx.client.findMany({
      where: { AND: [scope, { id: { in: group.flatMap(row => row.clientId ?? []) } }] },
      select: { id: true, displayName: true },
    });
    const names = new Map(clients.map(row => [row.id, row.displayName]));
    return { points: group.flatMap(row => {
      const name = names.get(row.clientId ?? '');
      return row.clientId && name ? [{ label: name, value: row._count, filter: { client: row.clientId } }] : [];
    }) };
  }

  private async linkedWork(c: WidgetContext, current: Prisma.SupportTicketWhereInput) {
    const { task, log } = await supportWorkScopes(c, current);
    const [taskCount, recorded, approved] = await Promise.all([
      task ? c.tx.task.count({ where: task }) : null,
      log ? c.tx.workLog.aggregate({ where: log,
        _count: true, _sum: { recordedSeconds: true } }) : null,
      log ? c.tx.workLog.aggregate({ where: { AND: [log, { status: 'APPROVED' }] },
        _sum: { recordedSeconds: true } }) : null,
    ]);
    return { points: points({
      'Linked Tasks': taskCount,
      'Linked Work Logs': recorded?._count ?? null,
      'Recorded hours': recorded ? hrs(recorded._sum.recordedSeconds) : null,
      'Approved hours': approved ? hrs(approved._sum.recordedSeconds) : null,
    }).map((point, index) => ({ ...point, filter: { part: ['TASKS', 'LOGS', 'LOGS', 'APPROVED'][index] } })) };
  }
}

export const supportAgeLabels = { RECENT: 'Up to 7 days', BETWEEN: '7 to 30 days', OLDER: 'Over 30 days' } as const;
export const supportWorkLabels = { TASKS: 'Linked Tasks', LOGS: 'Linked Work Logs', APPROVED: 'Approved Work Logs' } as const;

export function supportAgeScope(now: Date, part?: string): Prisma.SupportTicketWhereInput {
  const seven = new Date(+now - 7 * 86400000), thirty = new Date(+now - 30 * 86400000);
  const createdAt = part === 'RECENT' ? { gte: seven } : part === 'BETWEEN' ? { gte: thirty, lt: seven }
    : part === 'OLDER' ? { lt: thirty } : undefined;
  return { status: { notIn: ['RESOLVED', 'CLOSED', 'CANCELLED'] }, createdAt };
}

export async function supportWorkScopes(c: QueryContext, current: Prisma.SupportTicketWhereInput) {
  const scope = c.grants.can('tasks.view') ? await optionalScope(tasks({ ...c, filters: {} })) : null;
  const logs = c.grants.can('work_logs.view') ? await optionalScope(work({ ...c, filters: {} })) : null;
  const task: Prisma.TaskWhereInput | null = scope ? { AND: [scope, { supportLink: { is: { ticket: current } } }] } : null;
  const log: Prisma.WorkLogWhereInput | null = logs && task ? { AND: [logs, { task },
    { NOT: { correction: { is: { status: 'APPROVED' } } } }] } : null;
  return { task, log };
}
