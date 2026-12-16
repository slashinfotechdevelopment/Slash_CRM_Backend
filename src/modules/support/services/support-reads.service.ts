import { BadRequestException, Injectable, StreamableFile } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { SupportStatus, SupportType } from '../../../generated/prisma/enums';
import { PrismaService } from '../../../database/prisma.service';
import { invoiceWorkbook } from '../../billing/utils/billing-invoice-workbook.util';
import { ClientAccessService, employeeFilter } from '../../clients/services/client-access.service';
import { sanitizeCsvText } from '../../payments/utils/bank-statement-parser.util';
import { choice, dateOnly, idText, object, pageNumbers, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { TrainingAccessService } from '../../training/services/training-access.service';
import { SupportAccessService, ticketSelection } from './support-access.service';
import { SupportConversationService } from './support-conversation.service';
import { supportPermissions as p } from '../constants/support-permissions.constants';

const order = [{ createdAt: 'desc' }, { id: 'desc' }] satisfies Prisma.SupportTicketOrderByWithRelationInput[];
const active = { status: 'ACTIVE', deletedAt: null } as const;
const exportTypes: Record<SupportType, string> = { CUSTOMER_SUPPORT: 'Customer support', INTERNAL_SUPPORT: 'Internal support' };
const exportStatuses: Record<SupportStatus, string> = {
  OPEN: 'Open', ASSIGNED: 'Assigned', IN_PROGRESS: 'In progress', WAITING_CUSTOMER: 'Waiting for customer',
  ON_HOLD: 'On hold', RESOLVED: 'Resolved', CLOSED: 'Closed', REOPENED: 'Reopened', CANCELLED: 'Cancelled',
};

const register = { ...ticketSelection, _count: { select: { events: { where: { kind: 'REOPENED' } } } } } as const;

function dateRange(from: unknown, to: unknown) {
  const gte = from === undefined ? undefined : dateOnly(from, 'start date');
  const inclusiveEnd = to === undefined ? undefined : dateOnly(to, 'end date');
  if (gte && inclusiveEnd && inclusiveEnd < gte) throw new BadRequestException('End date precedes start date.');
  return { gte, lt: inclusiveEnd && new Date(inclusiveEnd.valueOf() + 86_400_000) };
}

@Injectable()
export class SupportReadsService {
  constructor(private readonly db: PrismaService, private readonly access: SupportAccessService,
    private readonly clients: ClientAccessService, private readonly conversation: SupportConversationService, private readonly training: TrainingAccessService) {}

  private async filter(tx: Tx, actor: Actor, input: unknown, permission: string) {
    const query = object(input, ['page', 'limit', 'type', 'status', 'priorityId', 'categoryId', 'departmentId', 'assigneeId',
      'clientId', 'offeringId', 'from', 'to', 'queue', 'search', 'format']);
    const paging = pageNumbers(query.page, query.limit);
    const id = (key: string) => query[key] === undefined ? undefined : idText(query[key]);
    const queue = query.queue === undefined ? undefined : choice(query.queue, ['my', 'unassigned'], 'queue');
    const search = query.search === undefined ? undefined : requiredText(query.search, 'ticket search', 180);
    const filters: Prisma.SupportTicketWhereInput = {
      type: query.type === undefined ? undefined : choice(query.type, Object.values(SupportType), 'ticket type'),
      status: query.status === undefined ? undefined : choice(query.status, Object.values(SupportStatus), 'ticket status'),
      priorityId: id('priorityId'), categoryId: id('categoryId'), clientId: id('clientId'),
      departmentId: id('departmentId'), assigneeId: id('assigneeId'), createdAt: dateRange(query.from, query.to),
      OR: search ? [{ number: { contains: search } }, { subject: { contains: search } }] : undefined,
    };
    const offeringId = id('offeringId');
    if (offeringId) {
      const catalog = await this.access.grant(tx, actor, 'catalog.view');
      const allowed = catalog.scopes.includes('ALL') ? {} : { OR: [
        ...(catalog.scopes.includes('OWN') ? [{ createdById: catalog.actorId }] : []),
        ...(catalog.scopes.includes('DEPARTMENT') ? [{ departmentId: { in: catalog.departmentIds } }] : []),
      ] };
      if (!await tx.serviceOffering.count({ where: { id: offeringId, deletedAt: null, ...allowed } })) {
        filters.id = '__none__';
      }
      const trainingScope = await this.training.visible(tx, actor);
      filters.references = { some: { OR: [
        { offeringId },
        { enrollment: { placements: { some: { batch: { AND: [trainingScope, { offeringId }] } } } } },
      ] } };
    }
    const queueWhere = queue === 'my' ? { assigneeId: actor.sub } :
      queue === 'unassigned' ? { assigneeId: null } : {};
    return { where: { AND: [await this.access.where(tx, actor, permission), filters, queueWhere] }, ...paging, format: query.format };
  }

  list(actor: Actor, input: unknown, report = false) {
    return this.db.$transaction(async tx => {
      const { where, page, size, skip } = await this.filter(tx, actor, input, report ? p.reports : p.view);
      const items = await tx.supportTicket.findMany({ where, select: register, orderBy: order, skip, take: size });
      return { items, page, size, total: await tx.supportTicket.count({ where }) };
    });
  }

  detail(actor: Actor, id: string) {
    return this.db.$transaction(async tx => {
      await this.access.ticket(tx, actor, id);
      return tx.supportTicket.findUniqueOrThrow({ where: { id }, select: ticketSelection });
    });
  }

  events(actor: Actor, id: string, pageValue?: string) {
    return this.db.$transaction(async tx => {
      await this.access.ticket(tx, actor, id);
      const { page, size, skip } = pageNumbers(pageValue, undefined);
      const seeNotes = await this.conversation.privateAccess(tx, actor, id);
      const where: Prisma.SupportEventWhereInput = { ticketId: id, ...(seeNotes ? {} :
        { kind: { notIn: ['PRIVATE_NOTE_ADDED', 'ATTACHMENT_ADDED'] } }) };
      const items = await tx.supportEvent.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip, take: size, select: { id: true, kind: true, createdAt: true, data: true, actor: { select: { id: true, name: true } } } });
      return { items, page, size, total: await tx.supportEvent.count({ where }) };
    });
  }

  destinations(actor: Actor, departmentId?: string) {
    return this.db.$transaction(async tx => {
      const grant = await this.access.grant(tx, actor, p.assign);
      if (!departmentId) return tx.department.findMany({ where: this.clients.departmentScope(grant),
        select: { id: true, name: true }, orderBy: { name: 'asc' } });
      const id = idText(departmentId);
      await this.access.destination(tx, actor, id, null);
      return tx.user.findMany({ where: { ...employeeFilter(id), authenticationRetiredAt: null },
        select: { id: true, name: true }, orderBy: { name: 'asc' } });
    });
  }

  clientsForSupport(actor: Actor, rawId?: string, search?: string) {
    return this.db.$transaction(async tx => {
      await this.access.grant(tx, actor, p.create);
      if (rawId) {
        const clientId = idText(rawId);
        await this.clients.parent(tx, actor, clientId);
        return tx.clientContact.findMany({ where: { ...active, clientId },
          select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 100 });
      }
      const scope = this.clients.where(await this.clients.grant(tx, actor, 'clients.view'));
      return tx.client.findMany({ where: { ...scope, ...active, displayName: search ? { contains: requiredText(search, 'Client search', 100) } : undefined },
        select: { id: true, displayName: true }, orderBy: { displayName: 'asc' }, take: 100 });
    });
  }

  dashboard(actor: Actor, input: unknown) {
    return this.db.$transaction(async tx => {
      const { where } = await this.filter(tx, actor, input, p.reports);
      return this.summarize(tx, where);
    });
  }

  async summarize(tx: Tx, where: Prisma.SupportTicketWhereInput) {
      const [status, departments, assignees, priorities, unassigned, response, resolution, reopenedCycles] = await Promise.all([
        tx.supportTicket.groupBy({ by: ['status'], where, _count: { _all: true } }),
        tx.supportTicket.groupBy({ by: ['departmentId'], where, _count: { _all: true } }),
        tx.supportTicket.groupBy({ by: ['assigneeId'], where, _count: { _all: true } }),
        tx.supportTicket.groupBy({ by: ['priorityId'], where, _count: { _all: true } }),
        tx.supportTicket.count({ where: { AND: [where, { assigneeId: null }] } }),
        tx.supportEvent.aggregate({ where: { ticket: where, kind: 'EMPLOYEE_REPLIED', elapsedMs: { not: null } },
          _avg: { elapsedMs: true }, _count: { _all: true } }),
        tx.supportEvent.aggregate({ where: { ticket: where, kind: 'RESOLVED', elapsedMs: { not: null } },
          _avg: { elapsedMs: true }, _count: { _all: true } }),
        tx.supportEvent.count({ where: { ticket: where, kind: 'REOPENED' } }),
      ]);
      const [deptNames, people, labels] = await Promise.all([
        tx.department.findMany({ where: { id: { in: departments.flatMap(r => r.departmentId ?? []) } }, select: { id: true, name: true } }),
        tx.user.findMany({ where: { id: { in: assignees.flatMap(r => r.assigneeId ?? []) } }, select: { id: true, name: true } }),
        tx.supportPriority.findMany({ where: { id: { in: priorities.map(r => r.priorityId) } }, select: { id: true, name: true } }),
      ]);
      const breakdown = (items: { id: string | null; count: number }[], names: { id: string; name: string }[]) =>
        items.map(item => ({ ...item, name: names.find(label => label.id === item.id)?.name ?? 'Unassigned' }));
      return {
        total: status.reduce((sum, row) => sum + row._count._all, 0), unassigned,
        status: Object.fromEntries(Object.values(SupportStatus).map(code => [code, status.find(row => row.status === code)?._count._all ?? 0])),
        departments: breakdown(departments.map(row => ({ id: row.departmentId, count: row._count._all })), deptNames),
        assignees: breakdown(assignees.map(row => ({ id: row.assigneeId, count: row._count._all })), people),
        priorities: breakdown(priorities.map(row => ({ id: row.priorityId, count: row._count._all })), labels),
        firstResponse: { averageMs: response._avg.elapsedMs, count: response._count._all },
        resolution: { averageMs: resolution._avg.elapsedMs, cycles: resolution._count._all }, reopenedCycles,
      };
  }

  async export(actor: Actor, input: unknown) {
    const result = await this.db.$transaction(async tx => {
      const { where, format } = await this.filter(tx, actor, input, p.reports);
      const exportWhere = await this.access.where(tx, actor, p.export);
      const items = await tx.supportTicket.findMany({ where: { AND: [where, exportWhere] }, orderBy: order, take: 25001, select: register });
      if (items.length > 25000) throw new BadRequestException('Narrow the report to 25,000 tickets or fewer.');
      return { format: choice(format, ['csv', 'xlsx'], 'export format'), items };
    });
    const rows = [['Number', 'Type', 'Subject', 'Status', 'Category', 'Priority', 'Client', 'Department', 'Employee',
      'Created at UTC', 'First response at UTC', 'Resolved at UTC', 'Closed at UTC', 'Reopening cycles'],
    ...result.items.map(row => [row.number, exportTypes[row.type], row.subject, exportStatuses[row.status], row.category.name, row.priority.name,
      row.client?.displayName ?? '', row.department?.name ?? '', row.assignee?.name ?? '', row.createdAt.toISOString(),
      row.firstResponseAt?.toISOString() ?? '', row.resolvedAt?.toISOString() ?? '', row.closedAt?.toISOString() ?? '',
      String(row._count.events)])];
    const xlsx = result.format === 'xlsx';
    const csvCell = (text: string) => '"' + sanitizeCsvText(text).replaceAll('"', '""') + '"';
    return new StreamableFile(xlsx ? invoiceWorkbook(rows, 'Support register') :
      Buffer.from('\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n')), {
      type: xlsx ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv; charset=utf-8',
      disposition: 'attachment; filename="support-register.' + result.format + '"',
    });
  }
}
