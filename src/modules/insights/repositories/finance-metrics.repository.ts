import { PaymentStatementsService } from '../../payments/services/payment-statements.service';
import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { BillingStatus, PaymentStatus } from '../../../generated/prisma/enums';
import { BillingReadsService } from '../../billing/services/billing-reads.service';
import { collectionStatuses } from '../../payments/repositories/payment-report-period.repository';
import { PaymentReportsService } from '../../payments/services/payment-reports.service';
import { ProjectCostingService } from '../../projects/services/project-costing.service';
import { coveragePoints, ProjectCostReportsRepository } from './project-cost-reports.repository';
import { executionPermissions as projectsPermissions } from '../../projects/constants/execution-permissions.constants';
import { D } from '../../quotations/utils/quotation-calculation.util';
import { points } from '../types/insight-contract.types';
import { status, total, wants, type Metrics, type QueryContext, type WidgetContext } from '../utils/insight-query.util';
import { serviceBillingReport, serviceSummary } from './billing-service-projection.repository';
import { paymentProjectAgreement } from './payment-project-scope.repository';
import { projects } from './execution-scope.repository';
import { financialTrainingEnrollment, trainingFeeSummary } from './training-financial-scope.repository';
import { insightAging } from '../utils/insight-aging.util';
import { trainingStipendReport } from './training-stipend-report.repository';

const limit = 5000;
const money = (label: string, value: string | null) => ({ label, value, unit: 'INR' });
const missing = (note: string) => ({ points: [], note });

export async function invoices(c: QueryContext & { section?: WidgetContext['widgets'][number]['section'] }, exporting = false): Promise<Prisma.BillingInvoiceWhereInput> {
  const { access, tx, actor, filters: f } = c;
  const scope = await access.invoice(tx, actor);
  return { AND: [scope, exporting ? await access.billing.invoiceFilter(tx, actor, 'billing.export') : {},
    { clientId: f.client, status: status(f.status, BillingStatus) },
    f.project || c.section === 'development' ? await projectBillingScope(c) : {}] };
}
async function projectBillingScope(c: QueryContext): Promise<Prisma.BillingInvoiceWhereInput> {
  const project = await projects({ ...c, filters: { project: c.filters.project, client: c.filters.client } });
  return { claims: { some: { line: { agreement: { OR: [{ project }, { change: { order: { project } } }] } } } } };
}

export async function payments(c: QueryContext, exporting = false): Promise<Prisma.PaymentRecordWhereInput> {
  const { access, tx, actor, filters: f } = c;
  const scope = await access.payment(tx, actor);
  return { AND: [scope, exporting ? await access.payment(tx, actor, true) : {},
    { clientId: f.client, status: status(f.status, PaymentStatus), methodKind: f.method, isSimulated: false }] };
}

@Injectable()
export class FinanceMetricsRepository {
  constructor(private readonly billingReads: BillingReadsService, private readonly paymentReports: PaymentReportsService,
    private readonly projectCosting: ProjectCostingService, private readonly statements: PaymentStatementsService,
    private readonly projectReports: ProjectCostReportsRepository) {}

  async billing(c: WidgetContext): Promise<Metrics> {
    const { tx, actor, period: { labels }, filters: f } = c;
    const result: Metrics = {};
    const input = { clientId: f.client, from: labels.from, to: labels.to };
    const extra = f.project || c.widgets[0]?.section === 'development' ? await projectBillingScope(c) : undefined;
    const issued = !f.status || f.status === 'ISSUED';
    if (!issued) {
      for (const key of ['register', 'trend', 'gst', 'adjustments', 'services'])
        result[key] = missing('The selected billing status has no issued financial totals.');
    }
    if (issued && wants(c, 'register', 'trend', 'gst', 'adjustments') && !f.offering && !f.serviceCategory) {
      const { current: register, previous } = await this.billingReads.registerComparison(actor, input, {
        from: labels.previousFrom, to: labels.previousTo,
      }, limit, tx, extra, { current: c.period.timestamps, previous: c.period.previousTimestamps, dateLabel: c.period.dateLabel });
      result.register = { points: [...points({ 'Issued tax documents': register.items.length }),
        money('Gross invoiced', register.gross), money('Net invoiced', register.net)] };
      result.adjustments = { points: [money('Credit notes', register.credits), money('Debit notes', register.debits)] };
      result.gst = { points: register.grouped.gst.map(row => money(row.label, row.net)) };
      result.register.previous = [...points({ 'Issued tax documents': previous.items.length }),
        money('Gross invoiced', previous.gross), money('Net invoiced', previous.net)];
      result.adjustments.previous = [money('Credit notes', previous.credits), money('Debit notes', previous.debits)];
      result.gst.previous = previous.grouped.gst.map(row => money(row.label, row.net));
      result.trend = { points: register.grouped.monthly.map(row => money(row.label, row.net)),
        previous: previous.grouped.monthly.map(row => money(row.label, row.net)) };
    }
    if (issued && (wants(c, 'services') || f.offering || f.serviceCategory)) {
      const scope = await invoices(c);
      const [current, previous] = await Promise.all([serviceSummary(c, scope), serviceSummary(c, scope, true)]);
      result.services = { points: current, previous,
        note: 'Issued amounts are apportioned to immutable claim lines. A missing offering or category is shown as Unattributed.' };
      if (f.offering || f.serviceCategory) {
        const report = await serviceBillingReport({ ...c, size: 0, skip: 0, exporting: false },
          { AND: [scope, { status: 'ISSUED', issuedAt: c.period.timestamps }] });
        result.register = { points: report.summary ?? [] };
        result.gst = { points: (report.summary ?? []).filter(point => point.label === 'Net GST') };
        result.adjustments = { points: (report.summary ?? []).filter(point => ['Credit notes', 'Debit notes'].includes(point.label)) };
        result.trend = { points: current, previous, note: 'Current and prior attributed periods for the selected service.' };
      }
    }
    if (wants(c, 'states')) {
      const where = await invoices(c);
      const group = await tx.billingInvoice.groupBy({ by: ['status'], where, _count: true });
      result.states = { points: [...points({ Documents: total(group) }),
        ...group.map(row => ({ label: row.status, value: row._count, filter: { status: row.status } }))] };
    }
    return result;
  }

  async payment(c: WidgetContext): Promise<Metrics> {
    const { tx, actor, filters: f, period: { labels, today } } = c;
    const result: Metrics = {};
    const statusFilter = collectionStatuses.find(status => status === f.status);
    const selectedOtherLifecycle = !!f.status && !statusFilter;
    if (wants(c, 'collections', 'methods', 'advances', 'refunds', 'cheques') && !selectedOtherLifecycle) {
      const input = { clientId: f.client, projectId: f.project, methodKind: f.method, from: labels.from, to: labels.to, groupBy: 'METHOD' };
      const summary = await this.paymentReports.collections(actor, input, 'payments.reports', undefined, tx, undefined, statusFilter);
      const s = summary.summary;
      result.collections = { points: [...points({ 'Confirmed payments': s.confirmedCount }),
        money('Gross collected', s.grossCollected), money('Net cash retained', s.netCashRetained)] };
      if (wants(c, 'collections', 'refunds')) {
        const prior = (await this.paymentReports.collections(actor, { ...input, from: labels.previousFrom,
          to: labels.previousTo }, 'payments.reports', undefined, tx, undefined, statusFilter)).summary;
        result.collections.previous = [...points({ 'Confirmed payments': prior.confirmedCount }),
          money('Gross collected', prior.grossCollected), money('Net cash retained', prior.netCashRetained)];
        result.refunds = { points: [money('Refunds disbursed', s.refundsDisbursed), money('Reversed or bounced', s.reversedOrBounced)],
          previous: [money('Refunds disbursed', prior.refundsDisbursed), money('Reversed or bounced', prior.reversedOrBounced)] };
      }
      result.methods = { points: summary.breakdown.map(row => ({ ...money(row.label, row.gross), filter: { method: row.key } })) };
      result.advances = { points: [money('Unallocated advance credit', s.unallocatedAdvanceCredit)] };
      result.cheques = { points: [money('Pending cheque reversal exposure', s.pendingChequeReversalExposure)] };
    }
    if (selectedOtherLifecycle) {
      for (const key of ['collections', 'methods', 'advances', 'refunds']) {
        result[key] = missing('The selected payment status has no confirmed collection activity.');
      }
      result.cheques = { points: [] };
    }
    if (wants(c, 'outstanding', 'aging', 'overdue', 'statement') && (!f.project || wants(c, 'statement'))) {
      const asOfDate = today.toISOString().slice(0, 10);
      const report = await insightAging(c, this.paymentReports, f.client);
      if (!f.client && wants(c, 'statement')) {
        const clients = new Set(report.items.map(row => row.clientId));
        result.statement = { points: [...points({ 'Clients with outstanding invoices': clients.size }),
          money('Portfolio outstanding', report.totals.outstanding)], note: 'Portfolio balance as of ' + asOfDate + '. Select a client for their statement.' };
      }
      result.outstanding = { points: [money('Outstanding', report.totals.outstanding)], note: 'As of ' + asOfDate };
      result.aging = { points: Object.entries(report.totals).filter(([key]) => key !== 'outstanding')
        .map(([key, value]) => {
          const [a, b, end] = key.replace('days_', '').split('_');
          const agingBucket = key === 'current' ? 'CURRENT' : b === 'plus' || end === 'plus' ? a + '+' : a + '-' + b;
          return { ...money(key.replaceAll('_', ' '), value), filter: { agingBucket } };
        }), note: 'As of ' + asOfDate };
      const overdue = report.items.filter(row => row.daysPastDue > 0);
      result.overdue = { points: [...points({ 'Overdue documents': overdue.length }),
        money('Overdue balance', overdue.reduce((sum, row) => sum.plus(row.outstandingAsOf), D()).toFixed(2))] };
    }
    if (f.project && wants(c, 'outstanding', 'aging', 'overdue')) {
      for (const key of ['outstanding', 'aging', 'overdue']) {
        result[key] = missing('Invoice balances use whole documents. Clear the project filter for authorized outstanding balances.');
      }
    }
    if (f.client && wants(c, 'statement')) result.statement = await this.statement(c);
    if (wants(c, 'pending', 'cheques')) {
      const where = { AND: [await payments(c), f.project ? { agreement: await paymentProjectAgreement(c, { id: f.project }) } : {}] };
      const states = await tx.paymentRecord.groupBy({ by: ['status'], where: { AND: [where, {
        status: { in: ['PENDING_VERIFICATION', 'PENDING_APPROVAL', 'PENDING_CLEARANCE'] },
      }] }, _count: true });
      result.pending = { points: states.map(row => ({ label: row.status, value: row._count, filter: { status: row.status } })) };
      if (wants(c, 'cheques')) {
        const status = await tx.paymentRecord.groupBy({ by: ['status'], where: { AND: [where, { methodKind: 'CHEQUE' }] }, _count: true });
        result.cheques.points.push(...status.map(row => ({ label: row.status, value: row._count, filter: { status: row.status } })));
      }
    }
    return result;
  }

  private async statement(c: WidgetContext) {
    const { tx, actor, filters: { client }, period: { labels } } = c;
    if (!client) return missing('Select a client for an opening balance and detailed statement.');
    try {
      const statement = await this.statements.clientStatement(actor, client, { from: labels.from, to: labels.to },
        'payments.reports', limit, tx);
      return { points: [money('Opening balance', statement.openingBalance),
        money('Period debits', statement.periodDebits), money('Period credits', statement.periodCredits),
        money('Closing net receivable', statement.closingNetReceivable), money('Unallocated credit', statement.unallocatedAdvanceCredit)],
        links: [{ label: 'Client Statements', path: '/finance/statements' }] };
    } catch (error) {
      if (error instanceof BadRequestException) return missing(error.message);
      if (error instanceof ForbiddenException) return missing('The client statement is unavailable under the current financial scope.');
      throw error;
    }
  }

  async costing(c: WidgetContext): Promise<Metrics> {
    const { tx, actor, filters } = c;
    if (!filters.project) {
      const result: Metrics = {};
      if (wants(c, 'recorded')) {
        const rows = await this.projectReports.portfolio(c, false);
        result.recorded = { points: this.projectReports.summary(rows, false),
          note: 'Known recorded costs omit unavailable amounts from incomplete costing.' };
      }
      if (wants(c, 'profit')) {
        const rows = await this.projectReports.portfolio(c, true);
        result.profit = { points: this.projectReports.summary(rows, true),
          note: 'A portfolio margin is unavailable when any authorized project in that currency has incomplete recorded costs.' };
      }
      return result;
    }
    const where = await projects(c, projectsPermissions.costing);
    const project = await tx.project.findFirst({ where, select: { id: true } });
    if (!project) return { recorded: missing('Project unavailable.'), profit: missing('Project unavailable.') };
    const result = await this.projectCosting.detail(actor, project.id, tx);
    const value = (label: string, value: string | null | undefined) => ({ label, value: value ?? null, unit: result.currency });
    const recorded = { points: [value('Known recorded costs', result.knownCosts), value('Planned cost', result.plannedCost),
      ...points({ 'Recorded cost exceeds plan': result.plannedCost == null ? null :
        D(result.knownCosts).gt(result.plannedCost) ? 'Yes' : result.unknownCosts ? null : 'No' }),
      ...points({ 'Approved Work Logs with incomplete costs': result.unknownCosts }),
      ...coveragePoints(result.unknownCosts ? 0 : 1, result.unknownCosts ? 1 : 0)],
      links: [{ label: 'Project costing', path: '/execution/projects/' + project.id }] };
    return { recorded, profit: { ...recorded, points: [...recorded.points, value('Recorded project margin', result.profit),
      value('Commercial value', result.revenue)], note: result.unknownCosts ? 'Approved work has incomplete costing.' : undefined } };
  }
}

export async function trainingFinance(c: WidgetContext): Promise<Metrics> {
  const result: Metrics = {};
  for (const [key, kind] of [['course', 'COURSE'], ['internship', 'INTERNSHIP']] as const) {
    if (!wants(c, key)) continue;
    const where = { ...await financialTrainingEnrollment(c, kind), createdAt: c.period.timestamps };
    result[key] = { points: (await trainingFeeSummary(c, where)).summary,
      note: 'Fee amounts are enrollment terms. Collections are reported in Payments.' };
  }
  if (wants(c, 'stipend')) {
    const report = await trainingStipendReport({ ...c, skip: 0, size: 0, exporting: false });
    result.stipend = { points: report.summary ?? [],
      note: 'Stipend amounts include approved adjustments. Disbursements are shown by payment status.' };
  }
  return result;
}
