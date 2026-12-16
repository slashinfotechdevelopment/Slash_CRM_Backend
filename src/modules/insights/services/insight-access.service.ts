import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { BillingAccessService, p as billing } from '../../billing/services/billing-access.service';
import { CatalogAccessService } from '../../catalog/services/catalog-access.service';
import { ClientAccessService } from '../../clients/services/client-access.service';
import { DealAccessService } from '../../deals/services/deal-access.service';
import { LeadReadsService } from '../../leads/services/lead-reads.service';
import { PaymentAccessService } from '../../payments/services/payment-access.service';
import { pp } from '../../payments/repositories/payment-audit.repository';
import { ProjectAccessService } from '../../projects/services/project-access.service';
import { WorkContextService } from '../../projects/services/work-context.service';
import { QuotationAccessService } from '../../quotations/services/quotation-access.service';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { SupportAccessService } from '../../support/services/support-access.service';
import { TaskRecordAccessService } from '../../tasks/services/task-record-access.service';
import { buildTaskVisibilityWhere } from '../../tasks/utils/task-visibility.util';
import { TrainingAccessService } from '../../training/services/training-access.service';
import { UserScopeService } from '../../users/services/user-scope.service';
import { insightPermissions, type WidgetDefinition } from '../types/insight-contract.types';

const requirements: Record<string, string[]> = {
  leads: ['leads.view'], deals: ['deals.view'], clients: ['clients.view'], quotes: ['quotations.view'],
  projects: ['execution_projects.view'], tasks: ['tasks.view'], work: ['work_logs.view'],
  training: ['execution_training.view'], trainingFinance: ['execution_training.view'],
  employees: ['users.view'], attendance: ['attendance.view'], leave: ['leave.view_requests'],
  leaveBalances: ['leave.view_balances'], billing: ['billing.view', 'billing.reports', 'clients.view'],
  payments: ['payments.view', 'payments.reports', 'clients.view'],
  support: ['support_tickets.view', 'support_tickets.reports'], inbox: ['notification_center.view'],
  notifications: ['notification_center.history'], notificationConfig: ['notification_center.admin'],
  costs: ['execution_projects.view', 'execution_projects.view_costing'],
};
const rank = ['OWN', 'ASSIGNED', 'DEPARTMENT', 'ALL'] as const;
type Scope = typeof rank[number];

export async function readGrants(tx: Tx, actor: Actor) {
  const direct = actor.userType === 'SUPER_ADMIN' ? [] : await tx.userPermission.findMany({
    where: { userId: actor.sub, permission: { status: 'ACTIVE' } },
    select: { effect: true, dataScope: true, permission: { select: { code: true } } },
  });
  const role = actor.userType === 'SUPER_ADMIN' ? [] : await tx.rolePermission.findMany({
    where: { permission: { status: 'ACTIVE' },
      role: { status: 'ACTIVE', deletedAt: null, users: { some: { userId: actor.sub } } } },
    select: { dataScope: true, permission: { select: { code: true } } },
  });
  const grants = new Map<string, Scope>();
  for (const { permission: { code }, dataScope } of role) {
    const current = grants.get(code);
    if (!current || rank.indexOf(current) < rank.indexOf(dataScope)) grants.set(code, dataScope);
  }
  const denies = new Set<string>();
  for (const { permission: { code }, effect, dataScope } of direct) {
    if (effect === 'DENY') {
      grants.delete(code);
      denies.add(code);
    } else if (dataScope) grants.set(code, dataScope);
  }
  const scope = (code: string) => actor.userType === 'SUPER_ADMIN' ? 'ALL' : grants.get(code);
  return { scope, can: (code: string) => Boolean(scope(code)), denied: (code: string) => denies.has(code) };
}

export type Grants = Awaited<ReturnType<typeof readGrants>>;

export function requireInsight(grants: Grants, permission: string, global = false) {
  if (!grants.can(permission) || global && grants.scope(permission) !== 'ALL')
    throw new ForbiddenException('The relevant workspace permission is required.');
}

export function widgetAllowed(widget: WidgetDefinition, g: Grants) {
  const personal = widget.section === 'my-work';
  const { source, measure } = widget;
  if (source === 'training' && measure === 'attendance') return g.can('execution_training.view') && g.can('execution_training.attendance');
  if (source === 'training' && ['syllabus', 'activities'].includes(measure)) return g.can('execution_training.view') && g.can('execution_training.learning');
  if (source === 'trainingFinance') return g.can('execution_training.view') && g.can(measure === 'stipend' ? 'execution_training.stipend_view' : 'execution_training.commercial');
  if (source === 'attendance' && measure === 'corrections') return g.can('attendance.view') && g.can('attendance.review_correction');
  if (source === 'projects' && measure === 'changes') return g.can('execution_projects.view') && g.can('change_orders.view');
  if (source === 'projects' && measure === 'estimates') return g.can('execution_projects.view') && g.can('work_logs.view');
  if (source === 'costs' && measure === 'profit') return requirements.costs.every(g.can) && g.can('execution_projects.view_profitability') && g.can('execution_projects.view_commercial');
  if (source === 'attendance' && personal) return !g.denied('attendance.view');
  if (source === 'leave' && personal) return g.can('leave.apply') && !g.denied('leave.view_requests');
  if (source === 'tasks' && personal && !g.can('tasks.view'))
    return g.can('tasks.view_own') && !g.denied('tasks.view');
  if (source === 'support' && personal) return g.can('support_tickets.view');
  if (source === 'approvals') return g.can('leave.approve') || measure !== 'leave' && (g.can('work_logs.review') || g.can('quotations.view') && g.can('quotations.approve') || g.can('billing.view') && g.can('billing.approve') && g.can('clients.view') ||
      ['attendance.approve_correction', 'attendance.approve_overtime', 'attendance.approve_wfh', 'payments.verify',
        'payments.approve', 'change_orders.approve'].some(g.can));
  if (source === 'actions') return g.can('tasks.create') || g.can('leave.apply') || g.can('attendance.check_in');
  if (source === 'schedule') return g.can('leads.view') || g.can('execution_training.view') ||
    g.can('execution_projects.view') || g.can('tasks.view') || !g.denied('tasks.view') && g.can('tasks.view_own');
  if (source === 'notifications') return g.scope('notification_center.history') === 'ALL';
  if (source === 'notificationConfig') return g.scope('notification_center.admin') === 'ALL';
  return requirements[source]?.every(g.can) ?? false;
}

export const canManage = (g: Grants) => g.scope(insightPermissions.manage) === 'ALL';

@Injectable()
export class InsightAccessService {
  constructor(readonly catalog: CatalogAccessService, readonly leads: LeadReadsService, readonly deals: DealAccessService,
    readonly clients: ClientAccessService, readonly quotes: QuotationAccessService, readonly projects: ProjectAccessService,
    readonly work: WorkContextService, readonly training: TrainingAccessService, readonly billing: BillingAccessService,
    readonly payments: PaymentAccessService, readonly support: SupportAccessService, readonly users: UserScopeService,
    readonly tasks: TaskRecordAccessService) {}

  lead(tx: Tx, actor: Actor) { return this.leads.buildLeadVisibilityWhere(actor.sub, actor.userType, 'leads.view', tx); }

  async deal(tx: Tx, actor: Actor) {
    return { AND: [this.deals.where(await this.deals.grant(tx, actor, 'deals.view')), { deletedAt: null }] };
  }

  async client(tx: Tx, actor: Actor) {
    return { AND: [this.clients.where(await this.clients.grant(tx, actor, 'clients.view')), { deletedAt: null }] };
  }

  async quote(tx: Tx, actor: Actor) {
    return this.quotes.where(await this.quotes.grant(tx, actor, 'quotations.view'));
  }

  invoice(tx: Tx, actor: Actor, exporting = false) {
    return this.billing.invoiceFilter(tx, actor, exporting ? billing.export : billing.report);
  }

  payment(tx: Tx, actor: Actor, exporting = false) {
    return this.payments.paymentFilter(tx, actor, exporting ? pp.export : pp.reports);
  }

  async task(tx: Tx, actor: Actor, g: Grants, personal = false): Promise<Prisma.TaskWhereInput> {
    const code = g.can('tasks.view') ? 'tasks.view' : personal && !g.denied('tasks.view') ? 'tasks.view_own' : 'tasks.view';
    const scope = await this.tasks.buildActorContext(actor.sub, actor.userType, code, tx);
    const visibleProject = await optionalScope(this.projects.rows(tx, actor)) ?? { OR: [] };
    const visibleBatch = await this.training.visible(tx, actor);
    return { AND: [buildTaskVisibilityWhere(scope),
      { OR: [{ projectId: null }, { project: visibleProject }] },
      { OR: [{ batchId: null }, { trainingBatch: visibleBatch }] }] };
  }

  async people(tx: Tx, actor: Actor, code: string): Promise<Prisma.UserWhereInput> {
    if (code === 'users.view') return this.users.buildDataScopeWhere(actor.sub, actor.userType, code, undefined, tx);
    const scope = await this.users.resolveActorDataScope(actor.sub, actor.userType, code, tx);
    const base: Prisma.UserWhereInput = { deletedAt: null, authenticationRetiredAt: null,
      userType: { code: 'EMPLOYEE' } };
    if (scope === 'ALL') return base;
    if (scope === 'OWN') return { ...base, id: actor.sub };
    if (scope === 'ASSIGNED') return { ...base, OR: [{ id: actor.sub }, { employeeProfile: { reportingToId: actor.sub } }] };
    const departments = await tx.userDepartment.findMany({ where: { userId: actor.sub }, select: { departmentId: true } });
    return { ...base, departments: { some: { departmentId: { in: departments.map(row => row.departmentId) } } } };
  }
}

export async function optionalScope<T>(request: Promise<T>): Promise<T | null> {
  try { return await request; }
  catch (error) {
    if (error instanceof ForbiddenException) return null;
    throw error;
  }
}
