import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma, Project } from '../../../generated/prisma/client';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { amountLimit, D, rounded } from '../../quotations/utils/quotation-calculation.util';
import { QuotationAccessService } from '../../quotations/services/quotation-access.service';
import { quotationPermissions } from '../../quotations/constants/quotation-permissions.constants';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { checkVersion, dateOnly, decimal, idText, nullableText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { executionAudit } from '../repositories/execution-audit.repository';
import { executionPermissions as p } from '../constants/execution-permissions.constants';
import { ensureOpen, ProjectAccessService } from './project-access.service';
import { changeNet } from '../utils/project-commercial-values.util';
import { ProjectCommercialService } from './project-commercial.service';
import { optionalId } from '../utils/project-input.util';
import { lockEmployee } from './work-context.service';

@Injectable()
export class ProjectCostingService {
  constructor(private readonly access: ProjectAccessService, private readonly txs: QuotationTransactionsService,
    private readonly commercial: ProjectCommercialService, private readonly quotes: QuotationAccessService) {}

  rate(actor: Actor, input: unknown) {
    const body = object(input, ['employeeId', 'departmentId', 'currency', 'amount', 'effectiveOn']);
    const employeeId = idText(body.employeeId), departmentId = idText(body.departmentId);
    const currency = requiredText(body.currency, 'currency', 3, /^[A-Z]{3}$/);
    const amount = decimal(body.amount, 'hourly cost', 2, '9999999999.99'), effectiveOn = dateOnly(body.effectiveOn, 'effective date');
    return this.txs.write(async tx => {
      const grant = await this.access.grant(tx, actor, p.rates);
      if (!grant.scopes.includes('ALL') && !(grant.scopes.includes('DEPARTMENT') && grant.departmentIds.includes(departmentId)))
        throw new ForbiddenException('Cost rate management requires this department scope.');
      await lockEmployee(tx, employeeId);
      await this.access.employee(tx, departmentId, employeeId);
      const history = await tx.employeeCostRate.findFirst({ where: { employeeId }, orderBy: { effectiveOn: 'desc' } });
      if (history && effectiveOn <= history.effectiveOn) throw new ConflictException('New rates must follow the latest effective date.');
      const row = await tx.employeeCostRate.create({ data: { employeeId, currency, amount, effectiveOn } });
      await executionAudit(tx, actor, 'EmployeeCostRate', row.id, 'CREATE', { employeeId, currency, effectiveOn: effectiveOn.toISOString() });
      return row;
    });
  }

  rates(actor: Actor, employee: string, department: string) {
    return this.txs.db.$transaction(async tx => {
      const grant = await this.access.grant(tx, actor, p.rates);
      if (!grant.scopes.includes('ALL') && !(grant.scopes.includes('DEPARTMENT') && grant.departmentIds.includes(department)))
        throw new ForbiddenException('Cost rate management requires this department scope.');
      await this.access.employee(tx, department, employee);
      return tx.employeeCostRate.findMany({ where: { employeeId: employee }, orderBy: { effectiveOn: 'desc' } });
    });
  }

  expense(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['category', 'description', 'reference', 'amount', 'spentOn', 'milestoneId']);
    const milestoneId = optionalId(body.milestoneId);
    const data = { description: requiredText(body.description, 'expense description', 500),
      category: requiredText(body.category, 'category', 32), amount: decimal(body.amount, 'amount', 2, amountLimit),
      reference: nullableText(body.reference, 'reference', 160), spentOn: dateOnly(body.spentOn, 'expense date'),
      createdById: actor.sub };
    return this.txs.write(async tx => {
      const project = await this.access.row(tx, actor, id, p.expenses, true);
      ensureOpen(project);
      if (milestoneId) await this.access.milestone(tx, id, milestoneId);
      const row = await tx.projectExpense.create({ data: { ...data, projectId: id, currency: project.currency, milestoneId } });
      await executionAudit(tx, actor, 'ProjectExpense', id, 'CREATE', { id: row.id, category: row.category });
      return row;
    });
  }

  setEstimate(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['version', 'amount', 'reason']);
    const estimate = body.amount == null ? null : decimal(body.amount, 'planned cost', 2, amountLimit);
    const reason = requiredText(body.reason, 'estimate reason', 500);
    return this.txs.write(async tx => {
      const project = await this.access.row(tx, actor, id, p.costEdit, true);
      await this.access.row(tx, actor, id, p.costing);
      ensureOpen(project);
      checkVersion(body.version, project.version);
      const result = await tx.project.update({ where: { id }, data: { plannedCost: estimate, version: { increment: 1 } },
        select: { version: true, plannedCost: true } });
      await executionAudit(tx, actor, 'ProjectCostEstimate', id, 'UPDATE', {
        from: project.plannedCost?.toFixed(2) ?? null, amount: estimate?.toFixed(2) ?? null, reason,
      });
      return result;
    });
  }

  detail(actor: Actor, id: string, transaction?: Tx) {
    const read = async (tx: Tx) => {
      const project = await this.access.row(tx, actor, id, p.costing);
      const showProfit = await this.access.can(tx, actor, id, p.profit) && await this.access.can(tx, actor, id, p.commercial);
      const commercial = showProfit ? await this.commercial.read(tx, project) : null;
      const [logs, expenses, estimate] = await Promise.all([
        tx.workLog.findMany({ where: { projectId: id, status: 'APPROVED',
          NOT: { correction: { is: { status: 'APPROVED' } } } }, select: { id: true, recordedSeconds: true, costSnapshot: true } }),
        tx.projectExpense.findMany({ where: { projectId: id }, orderBy: [{ spentOn: 'desc' }, { id: 'desc' }],
          include: { documents: { where: { media: { scanStatus: 'CLEAN', status: 'ACTIVE', visibility: 'PRIVATE', deletedAt: null } },
            select: { id: true, media: { select: { originalName: true } } } } } }),
        this.estimate(tx, actor, project.acceptanceId, id),
      ]);
      return { ...costSummary(project, logs, expenses, commercial?.netProjectRevenue), estimate, expenses };
    };
    return transaction ? read(transaction) : this.txs.db.$transaction(read);
  }

  async portfolioCosts(tx: Tx, actor: Actor, filter: Prisma.ProjectWhereInput, profit: boolean) {
    const scope = await this.access.rows(tx, actor, p.costing, ...(profit ? [p.profit, p.commercial] : []));
    const where = { AND: [scope, filter] };
    const result = [];
    let after: string | undefined;
    for (;;) {
      const projects = await tx.project.findMany({ where: { ...where, id: { gt: after } }, take: 200, orderBy: { id: 'asc' } });
      if (!projects.length) return result;
      const projectId = { in: projects.map(row => row.id) };
      const [labor, expenses, allocations, changes] = await Promise.all([
        tx.workLog.findMany({ where: { projectId, status: 'APPROVED', NOT: { correction: { is: { status: 'APPROVED' } } } },
          select: { projectId: true, recordedSeconds: true, costSnapshot: true } }),
        tx.projectExpense.groupBy({ by: ['projectId'], where: { projectId }, _sum: { amount: true } }),
        profit ? tx.projectAllocation.groupBy({ by: ['projectId'], where: { projectId }, _sum: { net: true } }) : [],
        profit ? tx.changeOrderAcceptance.findMany({ where: { order: { projectId } },
          select: { snapshot: true, order: { select: { projectId: true } } } }) : [],
      ]);
      const byProject = new Map<string, typeof labor>();
      for (const row of labor) {
        if (!row.projectId) continue;
        const list = byProject.get(row.projectId) ?? [];
        list.push(row);
        byProject.set(row.projectId, list);
      }
      const spent = new Map(expenses.map(row => [row.projectId, row._sum.amount]));
      const revenue = new Map(allocations.map(row => [row.projectId, D(row._sum.net ?? 0)]));
      for (const row of changes) {
        const id = row.order.projectId;
        revenue.set(id, (revenue.get(id) ?? D()).plus(changeNet(row.snapshot)));
      }
      for (const project of projects) {
        const sum = spent.get(project.id);
        result.push({ id: project.id, name: project.name, number: project.number, draftReference: project.draftReference,
          cost: costSummary(project, byProject.get(project.id) ?? [], sum ? [{ amount: sum }] : [],
            profit ? (revenue.get(project.id) ?? D()).toFixed(2) : undefined) });
      }
      if (projects.length < 200) return result;
      after = projects[projects.length - 1].id;
    }
  }

  private async estimate(tx: Tx, actor: Actor, id: string | null, projectId: string) {
    if (!id) return null;
    const acceptance = await tx.quotationAcceptance.findUnique({ where: { id }, include: { quotation: true, revision: true } });
    if (!acceptance || !await this.quotes.allowed(tx, actor, quotationPermissions.view, acceptance.quotation) ||
        !await this.quotes.allowed(tx, actor, quotationPermissions.costView, acceptance.quotation) ||
        (!acceptance.revision.current && !await this.quotes.allowed(tx, actor, quotationPermissions.history, acceptance.quotation)))
      return null;
    const allocations = await tx.projectAllocation.findMany({ where: { acceptanceId: id,
      projectId }, select: { lineKey: true } });
    const lines = allocations.map(row => row.lineKey);
    const costs = await tx.quotationCost.findMany({ where: { revisionId: acceptance.revisionId, retiredAt: null,
      OR: [{ itemKey: null }, { itemKey: { in: lines } }] }, select: { itemKey: true, quantity: true, unitCost: true } });
    const sum = (specific: boolean) => {
      const chosen = costs.filter(line => Boolean(line.itemKey) === specific);
      return chosen.length ? chosen.reduce((total, cost) => total.plus(rounded(D(cost.quantity).mul(cost.unitCost))), D()).toFixed(2) : null;
    };
    return { projectLineEstimate: sum(true), sharedAgreementEstimate: sum(false) };
  }
}

function costSummary(project: Pick<Project, 'currency' | 'plannedCost'>,
  logs: { recordedSeconds: number; costSnapshot: unknown }[], expenses: { amount: Prisma.Decimal }[], net?: string) {
  const unknownCosts = logs.filter(log => record(log.costSnapshot).state !== 'COSTED').length;
  const labor = logs.reduce((sum, log) => sum.plus(string(record(log.costSnapshot).amount) || '0'), D());
  const costs = expenses.reduce((sum, row) => sum.plus(row.amount), labor);
  const revenue = net === undefined ? null : D(net);
  const profit = revenue?.minus(costs);
  return { currency: project.currency, revenue: revenue?.toFixed(2), plannedCost: project.plannedCost?.toFixed(2) ?? null,
    approvedHours: D(logs.reduce((sum, log) => sum + log.recordedSeconds, 0)).div(3600).toFixed(2),
    knownLabor: labor.toFixed(2), unknownCosts, knownCosts: costs.toFixed(2),
    profit: unknownCosts || !profit ? null : profit.toFixed(2),
    marginPercent: unknownCosts || !profit || !revenue || revenue.isZero() ? null : profit.div(revenue).mul(100).toFixed(2) };
}
