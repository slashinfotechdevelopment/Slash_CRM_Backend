import { ForbiddenException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import type { EventRef } from '../../notifications/repositories/notification-events.repository';
import { optionalScope } from '../services/insight-access.service';
import type { QueryContext } from '../utils/insight-query.util';

type Reference = Pick<EventRef, 'kind' | 'module' | 'recordId' | 'sourceId'>;
const idSelect = { id: true } as const;

export async function visibleNotificationReferences<T extends Reference>(c: QueryContext, rows: T[]): Promise<T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(row.module);
    if (group) group.push(row);
    else groups.set(row.module, [row]);
  }
  const visible: T[] = [];
  for (const [module, group] of groups) {
    const accepted = await optionalScope(authorized(c, module, group));
    if (accepted) visible.push(...accepted);
  }
  return visible;
}

async function authorized<T extends Reference>(c: QueryContext, module: string, rows: T[]): Promise<T[]> {
  const { tx, actor, access } = c;
  const id = { in: [...new Set(rows.map(row => row.recordId))] };
  const byRecord = async (items: Promise<{ id: string }[]>) => {
    const allowed = new Set((await items).map(row => row.id));
    return rows.filter(row => allowed.has(row.recordId));
  };
  switch (module) {
    case 'leads': return byRecord(tx.lead.findMany({ where: { AND: [{ id }, await access.lead(tx, actor)] }, select: idSelect }));
    case 'deals': return byRecord(tx.deal.findMany({ where: { AND: [{ id }, await access.deal(tx, actor)] }, select: idSelect }));
    case 'clients': return byRecord(tx.client.findMany({ where: { AND: [{ id, status: 'ACTIVE' }, await access.client(tx, actor)] }, select: idSelect }));
    case 'tasks': return byRecord(tx.task.findMany({ where: { AND: [{ id }, await access.task(tx, actor, c.grants)] }, select: idSelect }));
    case 'projects': return byRecord(tx.project.findMany({ where: { AND: [{ id }, await access.projects.rows(tx, actor)] }, select: idSelect }));
    case 'work_logs': return byRecord(tx.workLog.findMany({ where: { AND: [{ id }, await access.work.where(tx, actor)] }, select: idSelect }));
    case 'support': return byRecord(tx.supportTicket.findMany({ where: { AND: [{ id }, await access.support.where(tx, actor)] }, select: idSelect }));
    case 'billing': return byRecord(tx.billingInvoice.findMany({ where: { AND: [{ id }, await access.billing.invoiceFilter(tx, actor)] }, select: idSelect }));
    case 'agreements': return byRecord(tx.billingAgreement.findMany({ where: { AND: [{ id }, await access.billing.agreementFilter(tx, actor)] }, select: idSelect }));
    case 'payments': return byRecord(tx.paymentRecord.findMany({ where: {
      AND: [{ id, isSimulated: false }, await access.payments.paymentFilter(tx, actor)],
    }, select: idSelect }));
    case 'training': return training(c, rows);
    case 'quotations': return quotations(c, rows);
    case 'attendance': return byRecord(tx.attendanceRecord.findMany({ where: { id, user: await people(c, 'attendance') }, select: idSelect }));
    case 'leave': return byRecord(tx.leaveRequest.findMany({ where: { id, user: await people(c, 'leave') }, select: idSelect }));
    default: return [];
  }
}

async function training<T extends Reference>(c: QueryContext, rows: T[]) {
  const { tx, actor, access } = c;
  const ids = rows.filter(row => row.kind === 'training.completed').map(row => row.recordId);
  const enrollments = ids.length ? await tx.trainingEnrollment.findMany({ where: { id: { in: ids } }, select: { id: true,
    placements: { orderBy: [{ startsOn: 'desc' }, { id: 'desc' }], take: 1, select: { batchId: true } } } }) : [];
  const latest = new Map(enrollments.map(row => [row.id, row.placements[0]?.batchId]));
  const batchId = (row: T) => row.kind === 'training.completed' ? latest.get(row.recordId) : row.recordId;
  const scoped = await access.training.where(tx, actor);
  const batches = await tx.trainingBatch.findMany({ where: { AND: [scoped, { id: {
    in: rows.flatMap(row => batchId(row) ?? []),
  } }] }, select: idSelect });
  const visible = new Set(batches.map(row => row.id));
  return rows.filter(row => visible.has(batchId(row) ?? ''));
}

async function quotations<T extends Reference>(c: QueryContext, rows: T[]) {
  const { tx, actor, access } = c;
  const visible = await access.quote(tx, actor);
  const quotes = new Set((await tx.quotation.findMany({
    where: { AND: [visible, { id: { in: rows.map(row => row.recordId) } }] }, select: idSelect,
  })).map(row => row.id));
  const sourceIds = rows.flatMap(row => row.sourceId ?? []);
  if (!sourceIds.length) return rows.filter(row => quotes.has(row.recordId));
  const history = await optionalScope(access.quotes.grant(tx, actor, 'quotations.view_history'));
  const revisionScope = history ? { OR: [{ current: true }, { quotation: access.quotes.where(history) }] } : { current: true };
  const revisions = new Map((await tx.quotationRevision.findMany({
    where: { ...revisionScope, id: { in: sourceIds }, quotationId: { in: [...quotes] } },
    select: { id: true, quotationId: true },
  })).map(row => [row.id, row.quotationId]));
  return rows.filter(row => quotes.has(row.recordId) && (!row.sourceId || revisions.get(row.sourceId) === row.recordId));
}

async function people(c: QueryContext, module: 'attendance' | 'leave'): Promise<Prisma.UserWhereInput> {
  const { tx, actor, access, grants } = c;
  if (actor.userType === 'SUPER_ADMIN') return {};
  const view = module === 'attendance' ? 'attendance.view' : 'leave.view_requests';
  const own = module === 'attendance' ? view : 'leave.apply';
  const scope = await optionalScope(access.catalog.resolve(tx, actor, view, 'execution'));
  const ownScope = module === 'attendance' ? null : await optionalScope(access.catalog.resolve(tx, actor, own, 'execution'));
  const self = !grants.denied(view) && !grants.denied(own) &&
    (module === 'attendance' || ownScope?.scopes.some(entry => ['ALL', 'OWN', 'ASSIGNED'].includes(entry)));
  const OR: Prisma.UserWhereInput[] = [];
  if (self) OR.push({ id: actor.sub });
  if (scope?.scopes.includes('ALL')) OR.push({ id: { not: actor.sub } });
  else if (scope?.scopes.includes('DEPARTMENT')) OR.push({ id: { not: actor.sub },
    departments: { some: { departmentId: { in: scope.departmentIds }, department: { status: 'ACTIVE', deletedAt: null } } },
  });
  if (!OR.length) throw new ForbiddenException('Notification source is unavailable.');
  return { OR };
}

export class NotificationSourceScopeRepository {
  private readonly known = new Map<string, boolean>();
  private readonly limit = 4000;

  constructor(private readonly context: QueryContext) {}

  async filter<T extends Reference>(rows: T[]) {
    const key = (row: T) => JSON.stringify([row.module, row.kind, row.recordId, row.sourceId]);
    const unique = new Map(rows.map(row => [key(row), row]));
    const missing = [...unique].filter(([id]) => !this.known.has(id)).map(([, row]) => row);
    const accepted = new Set((await visibleNotificationReferences(this.context, missing)).map(key));
    const result = rows.filter(row => this.known.get(key(row)) ?? accepted.has(key(row)));
    for (const row of missing) {
      const id = key(row);
      this.known.set(id, accepted.has(id));
    }
    while (this.known.size > this.limit) {
      const oldest = this.known.keys().next().value;
      if (oldest === undefined) break;
      this.known.delete(oldest);
    }
    return result;
  }
}
