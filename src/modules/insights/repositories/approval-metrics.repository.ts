import { optionalScope } from '../services/insight-access.service';
import { PaymentReportsService } from '../../payments/services/payment-reports.service';
import { digest } from '../../billing/utils/billing-values.util';
import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { QuotationReadsService } from '../../quotations/services/quotation-reads.service';
import { points, type Metric } from '../types/insight-contract.types';
import { date, wants, type Metrics, type QueryContext, type ReportContext, type WidgetContext } from '../utils/insight-query.util';
import { managementExceptionReport, managementExceptions } from './management-exceptions.repository';
import { approvalQueueKey } from './approval-queue-filters.repository';
import { OperationalApprovalsRepository } from './operational-approvals.repository';
import { work } from './execution-scope.repository';

@Injectable()
export class ApprovalMetricsRepository {
  constructor(private readonly quotations: QuotationReadsService, private readonly operational: OperationalApprovalsRepository,
    private readonly payments: PaymentReportsService) {}

  async run(c: WidgetContext): Promise<Metrics> {
    const { grants } = c;
    const leave = grants.can('leave.approve') && !grants.denied('leave.view_requests') ? await this.leave(c) : { points: [] };
    const eligible: Metric = { points: leave.points.map(point => ({ ...point, report: 'eligible-approvals',
      filter: { part: approvalQueueKey('Eligible Leave approvals') } })), links: [] };
    if (!wants(c, 'eligible')) return { eligible, leave };
    const lists = await this.lists(c);
    for (const [queue, rows] of lists) eligible.points.push({ label: queue, value: rows.length, report: 'eligible-approvals',
      filter: { part: approvalQueueKey(queue) } });
    if (grants.can('insights.reports')) (eligible.links ??= []).push({
      label: 'Eligible approval records', path: '/reports?report=eligible-approvals',
    });
    if (c.widgets.some(widget => widget.section === 'management')) {
      const attention = await managementExceptions(c, this.payments);
      eligible.points.push(...attention.points);
      (eligible.links ??= []).push(...attention.links);
    }
    return { eligible, leave };
  }

  exceptions(c: ReportContext) { return managementExceptionReport(c, this.payments); }

  async report(c: ReportContext) {
    const lists = c.measure === 'leave' ? [] : await this.lists(c);
    const { grants, tx } = c;
    if (grants.can('leave.approve') && !grants.denied('leave.view_requests')) {
      const where = await this.leaveScope(c);
      const leave = await tx.leaveRequest.findMany({ where, select: { requestNumber: true, createdAt: true }, take: 5001 });
      if (leave.length > 5000) throw new BadRequestException('Narrow the eligible Leave approval queue.');
      lists.push(['Eligible Leave approvals', leave.map(row => ({ reference: row.requestNumber, createdAt: row.createdAt }))]);
    }
    const selected = lists.filter(([queue]) => !c.filters.part || approvalQueueKey(queue) === c.filters.part);
    const rows = selected.flatMap(([queue, items]) => items.map(item => ({ ...item, queue })))
      .sort((a, b) => +b.createdAt - +a.createdAt || a.queue.localeCompare(b.queue) || a.reference.localeCompare(b.reference));
    return { total: rows.length, summary: points(Object.fromEntries(selected.map(([queue, items]) => [queue, items.length]))),
      rows: rows.slice(c.skip, c.skip + c.size).map(row => ({ Queue: row.queue, Reference: row.reference, Created: row.createdAt.toISOString() })) };
  }

  private async lists(c: QueryContext): Promise<[string, { reference: string; createdAt: Date }[]][]> {
    const { tx, actor, grants } = c;
    const result: [string, { reference: string; createdAt: Date }[]][] = [];
    if (grants.can('work_logs.view') && grants.can('work_logs.review')) {
      const scope = await optionalScope(work({ ...c, personal: false, filters: {} }, 'work_logs.review'));
      if (scope) {
        const where = { AND: [scope, { employeeId: { not: actor.sub }, status: 'SUBMITTED' as const }] };
        const rows = await tx.workLog.findMany({ where, select: { id: true, createdAt: true, correctionOfId: true }, take: 5001 });
        if (rows.length > 5000) throw new BadRequestException('Narrow the eligible Work Log review queue.');
        const correctionIds = rows.filter(row => row.correctionOfId).map(row => row.id);
        const self = correctionIds.length ? await tx.auditLog.findMany({ where: { module: 'execution', entityType: 'WorkLog',
          action: 'CREATE', actorUserId: actor.sub, entityId: { in: correctionIds } }, select: { entityId: true } }) : [];
        const excluded = new Set(self.map(row => row.entityId));
        result.push(['Eligible Work Log reviews', rows.filter(row => !excluded.has(row.id))
          .map(row => ({ reference: row.id, createdAt: row.createdAt }))]);
      }
    }
    if (grants.can('quotations.view') && grants.can('quotations.approve')) {
      const quoteRows = [];
      const size = 100;
      for (let page = 1; ; page++) {
        const batch = await this.quotations.list(actor, { limit: size, page }, true, 5000, tx);
        quoteRows.push(...batch.items);
        if (quoteRows.length >= batch.total || !batch.items.length) break;
      }
      const details = await tx.quotation.findMany({ where: { id: { in: quoteRows.map(row => row.id) } },
        select: { id: true, createdAt: true } });
      const dates = new Map(details.map(row => [row.id, row.createdAt]));
      result.push(['Eligible Quotation approvals', quoteRows.flatMap(row => {
        const createdAt = dates.get(row.id);
        return createdAt ? [{ reference: row.number ?? row.draftReference, createdAt }] : [];
      })]);
    }
    if (grants.can('billing.view') && grants.can('billing.approve') && grants.can('clients.view')) {
      const scope = await c.access.billing.invoiceFilter(tx, actor, 'billing.approve');
      const rows = await tx.billingInvoice.findMany({ where: { AND: [scope, { status: 'PENDING_APPROVAL',
        creatorId: { not: actor.sub } }] }, select: { id: true, number: true, createdAt: true, financialHash: true, financial: true,
        reviews: { where: { actorId: actor.sub }, select: { financialHash: true } } }, take: 5001 });
      if (rows.length > 5000) throw new BadRequestException('Narrow the eligible Billing approval queue.');
      const eligible = rows.filter(row => digest(row.financial) === row.financialHash &&
        !row.reviews.some(review => review.financialHash === row.financialHash));
      result.push(['Pending independent Billing reviews', eligible.map(row => ({ reference: row.number ?? row.id, createdAt: row.createdAt }))]);
    }
    const groups = new Map<string, { reference: string; createdAt: Date }[]>();
    for (const row of await this.operational.read(c)) {
      const group = groups.get(row.queue) ?? [];
      group.push({ reference: row.reference, createdAt: row.createdAt });
      groups.set(row.queue, group);
    }
    result.push(...groups);
    return result;
  }

  private async leaveScope(c: QueryContext): Promise<Prisma.LeaveRequestWhereInput> {
    const { tx, actor } = c;
    const grant = await c.access.catalog.resolve(tx, actor, 'leave.approve', 'execution');
    const scope: Prisma.LeaveRequestWhereInput[] = [];
    if (grant.scopes.includes('DEPARTMENT')) scope.push({ user: { departments: { some: {
      departmentId: { in: grant.departmentIds }, department: { status: 'ACTIVE', deletedAt: null },
    } } } });
    if (grant.scopes.includes('ASSIGNED')) scope.push({ approvals: { some: {
      approverUserId: actor.sub, level: 1, decision: 'PENDING',
    } } });
    return { status: 'PENDING', userId: { not: actor.sub }, ...(grant.scopes.includes('ALL') ? {} : { OR: scope }) };
  }

  private async leave(c: QueryContext): Promise<Metric> {
    const { tx } = c;
    const where = await this.leaveScope(c);
    const count = await tx.leaveRequest.count({ where });
    const detail = await tx.leaveRequest.findMany({ where, select: { requestNumber: true, startDate: true },
      take: 6, orderBy: [{ startDate: 'asc' }, { id: 'asc' }] });
    return { points: [...points({ 'Eligible Leave approvals': count }),
      ...detail.map(row => ({ label: row.requestNumber, value: date(row.startDate) }))] };
  }
}
