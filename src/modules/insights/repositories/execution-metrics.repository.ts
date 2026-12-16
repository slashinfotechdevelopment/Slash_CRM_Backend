import type { ProjectsService } from '../../projects/services/projects.service';
import { weightedMilestoneProgress } from '../../projects/utils/project-progress.util';
import { optionalScope } from '../services/insight-access.service';
import { executionPermissions as p } from '../../projects/constants/execution-permissions.constants';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { D } from '../../quotations/utils/quotation-calculation.util';
import { terminalProjects } from '../../projects/services/project-access.service';
import { ProjectProgressMethod } from '../../../generated/prisma/enums';
import { distribution, points } from '../types/insight-contract.types';
import { date, hrs, total, wants, type Metrics, type SourceQuery, type WidgetContext } from '../utils/insight-query.util';
import { projectHourPoints, projectRiskPoints } from './project-risk-projections.repository';
import { personalPerformance } from './personal-metrics.repository';
import { projects, tasks, work } from './execution-scope.repository';

export async function projectMetrics(c: WidgetContext, service: ProjectsService): Promise<Metrics> {
  const { tx, period } = c;
  const where = await projects(c);
  const result: Metrics = {};
  if (wants(c, 'overview', 'personal', 'progress')) {
    const statuses = await tx.project.groupBy({ by: ['status'], where, _count: true });
    const state = { points: [...points({ Projects: total(statuses) }), ...distribution(statuses, row => row.status)] };
    result.overview = state;
    result.personal = state;
    if (wants(c, 'progress')) {
      const selected = c.filters.project ? await tx.project.findFirst({ where }) : null;
      if (selected) {
        const taskScope = selected.progressMethod === 'TASKS' && c.grants.can('tasks.view')
          ? await optionalScope(c.access.task(tx, c.actor, c.grants)) : null;
        const scopedProgress = selected.progressMethod === 'TASKS' && !taskScope ? null :
          await service.progress(tx, selected, taskScope ?? undefined);
        result.progress = { points: points({ 'Project progress (%)': scopedProgress }),
          links: [{ label: selected.name, path: '/execution/projects/' + selected.id }] };
      } else {
        const manual = await tx.project.aggregate({ where: { AND: [where, { progressMethod: 'MANUAL' }] },
          _avg: { manualProgress: true }, _count: true });
        const portfolio = await tx.project.findMany({ where: { AND: [where, { progressMethod: 'MILESTONES' }] },
          select: { milestones: { where: { status: { not: 'CANCELLED' } }, select: { weight: true, progress: true } } } });
        const milestoneProgress = portfolio.length
          ? Math.round(portfolio.reduce((sum, row) => sum + weightedMilestoneProgress(row.milestones), 0) / portfolio.length) : null;
        const taskScope = c.grants.can('tasks.view') ? await optionalScope(c.access.task(tx, c.actor, c.grants)) : null;
        const taskProjects = { AND: [where, { progressMethod: 'TASKS' as const }] };
        const [count, averages] = taskScope ? await Promise.all([
          tx.project.count({ where: taskProjects }),
          tx.task.groupBy({ by: ['projectId'], where: { AND: [taskScope, { project: taskProjects,
            deletedAt: null, status: { not: 'CANCELLED' } }] }, _avg: { progress: true } }),
        ]) : [0, []] as const;
        const progress = averages.reduce((sum, row) => sum + Math.round(row._avg.progress ?? 0), 0);
        result.progress = { points: [
          { label: 'Average manual progress (%)', value: manual._avg.manualProgress, filter: { part: ProjectProgressMethod.MANUAL } },
          { label: 'Average milestone progress (%)', value: milestoneProgress, filter: { part: ProjectProgressMethod.MILESTONES } },
          { label: 'Average task-based project progress (%)', value: count ? Math.round(progress / count) : null,
            filter: { part: ProjectProgressMethod.TASKS } },
        ], note: 'Task-based progress averages the per-project progress within authorized tasks. Projects with no matching tasks contribute zero.' };
      }
    }
  }
  if (wants(c, 'deadlines', 'risks', 'personal')) {
    const active = { AND: [where, { status: { notIn: terminalProjects } }] };
    const overdue = await tx.project.count({ where: { ...active, plannedEnd: { lt: period.today } } });
    const soon = await tx.project.findMany({ where: { ...active, plannedEnd: { gte: period.today,
      lt: new Date(period.today.getTime() + 30 * 86400000) } },
      select: { name: true, id: true, plannedEnd: true }, orderBy: [{ plannedEnd: 'asc' }, { id: 'asc' }], take: 6 });
    result.deadlines = { points: points({ Overdue: overdue, ...Object.fromEntries(soon.map(row => [row.name, date(row.plannedEnd)])) }),
      links: soon.map(row => ({ label: row.name, path: '/execution/projects/' + row.id })) };
    const lateMilestones = await tx.projectMilestone.count({ where: { project: where, plannedEnd: { lt: period.today },
      status: { notIn: ['COMPLETED', 'CANCELLED'] } } });
    if (wants(c, 'risks')) result.risks = { points: await projectRiskPoints(c, where),
      note: 'Unbilled milestones are completed milestones with a visible billing document or schedule awaiting issuance.' };
    if (result.personal) result.personal.points.push(...points({ 'Overdue projects': overdue, 'Overdue milestones': lateMilestones }));
  }
  if (wants(c, 'milestones')) result.milestones = { points: distribution(await tx.projectMilestone.groupBy({
    by: ['status'], where: { project: where }, _count: true,
  }), row => row.status) };
  if (wants(c, 'deliverables')) result.deliverables = { points: distribution(await tx.projectDeliverable.groupBy({
    by: ['status'], where: { project: where }, _count: true,
  }), row => row.status) };
  if (wants(c, 'estimates')) result.estimates = { points: await projectHourPoints(c, where) };
  if (wants(c, 'changes')) {
    const permitted = await projects(c, p.changeView);
    const group = await tx.changeOrderRevision.groupBy({ by: ['status'], where: { current: true,
      order: { project: permitted } }, _count: true });
    const commercial = c.grants.can(p.commercial) ? await optionalScope(projects(c, p.changeView, p.commercial)) : null;
    const accepted = commercial ? await tx.changeOrderAcceptance.findMany({ where: { order: { project: commercial } },
      select: { snapshot: true, order: { select: { project: { select: { currency: true } } } } } }) : [];
    const sums = new Map<string, ReturnType<typeof D>>();
    for (const row of accepted) {
      const snapshot = record(row.snapshot);
      const amount = string(record(snapshot.totals).grandTotal);
      if (!amount) continue;
      const currency = string(record(snapshot.document).currency) || row.order.project.currency;
      sums.set(currency, (sums.get(currency) ?? D()).plus(amount));
    }
    result.changes = { points: [...distribution(group, row => row.status),
      ...[...sums].map(([unit, value]) => ({ label: 'Accepted Change Order value', value: value.toFixed(2), unit }))] };
  }
  return result;
};

export const taskMetrics: SourceQuery = async c => {
  const where = await tasks(c), { tx, period } = c;
  const current = await tx.task.groupBy({ by: ['status'], where, _count: true });
  const result: Metrics = { overview: { points: [...points({ Tasks: total(current) }), ...distribution(current, row => row.status)] } };
  if (wants(c, 'queue')) {
    const overdue = await tx.task.count({ where: { AND: [where, { dueDate: { lt: period.now },
      status: { notIn: ['COMPLETED', 'CANCELLED'] } }] } });
    result.queue = { points: [...result.overview.points, ...points({ Overdue: overdue })] };
  }
  if (wants(c, 'workload')) {
    const group = await tx.task.groupBy({ by: ['assigneeId'], where: { AND: [where, { status: { notIn: ['COMPLETED', 'CANCELLED'] } }] },
      _count: true, orderBy: { _count: { assigneeId: 'desc' } }, take: 20 });
    const employees = await tx.user.findMany({ where: { id: { in: group.flatMap(row => row.assigneeId ?? []) },
      userType: { code: 'EMPLOYEE' } }, select: { id: true, name: true } });
    const names = new Map(employees.map(row => [row.id, row.name]));
    result.workload = { points: distribution(group, row => names.get(row.assigneeId ?? '') ?? 'Unassigned') };
  }
  return result;
};

export const workMetrics: SourceQuery = async c => {
  const where = await work(c), { tx, period } = c;
  const logs = async (workDate: typeof period.dates) => {
    const rows = await tx.workLog.groupBy({ by: ['status'], where: { AND: [where, { workDate,
      NOT: { correction: { is: { status: 'APPROVED' } } } }] }, _sum: { recordedSeconds: true }, _count: true });
    const billing = c.grants.can('billing.view') && c.grants.can('billing.approve_hours') && c.grants.can('clients.view')
      ? await optionalScope(c.access.billing.agreementFilter(tx, c.actor, 'billing.approve_hours')) : null;
    const billable = billing ? await tx.billingWorkApproval.aggregate({ where: {
      classification: 'BILLABLE', line: { agreement: billing }, log: { AND: [where, { workDate, status: 'APPROVED',
        NOT: { correction: { is: { status: 'APPROVED' } } } }] },
    }, _sum: { seconds: true } }) : null;
    return points({ 'Work Logs': total(rows), ...(billable ? { 'Classified billable hours': hrs(billable._sum.seconds) } : {}), 'Recorded hours': hrs(rows.reduce((sum, row) => sum + (row._sum.recordedSeconds ?? 0), 0)),
      'Approved hours': hrs(rows.find(row => row.status === 'APPROVED')?._sum.recordedSeconds),
      'Awaiting review': rows.find(row => row.status === 'SUBMITTED')?._count ?? 0 });
  };
  const hours = { points: await logs(period.dates), previous: await logs(period.previousDates) };
  const result: Metrics = { hours, performance: hours };
  if (c.personal && wants(c, 'performance')) result.performance = await personalPerformance(c, hours);
  if (wants(c, 'personal')) {
    const pending = await tx.workLog.count({ where: { AND: [where, { status: 'SUBMITTED' }] } });
    const corrections = await tx.workLog.count({ where: { AND: [where, { correctionOfId: { not: null },
      status: { in: ['DRAFT', 'SUBMITTED'] } }] } });
    result.personal = { ...hours, points: [...hours.points.filter(point => point.label !== 'Awaiting review'),
      ...points({ 'Awaiting review now': pending, 'Open corrections': corrections })] };
  }
  return result;
};
