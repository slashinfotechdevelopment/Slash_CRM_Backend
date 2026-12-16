import { attributionPart, attributionParts, confirmationCohort } from './sales-attribution.repository';
import { string } from '../../commercial-documents/utils/document-projection.util';
import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import {
  AttendanceStatus, BillingStatus, DealStatus, ExecutionReviewStatus, LeadSource, LeadStatus, LeaveRequestStatus, NotificationChannel, NotificationDeliveryState, OfferingType,
  PaymentStatus, ProjectStatus, QuotationStatus, RecordStatus, SupportStatus, TaskStatus, TrainingBatchStatus,
} from '../../../generated/prisma/enums';
import { parsePolicyConfig } from '../../payments/services/payment-policy.service';
import { eventLabel, eventTypes, modules } from '../../notifications/repositories/notification-events.repository';
import type { FilterKey } from '../types/insight-contract.types';
import type { QueryContext } from '../utils/insight-query.util';
import { financialTrainingEnrollment } from './training-financial-scope.repository';
import { batches, projects, tasks, work } from './execution-scope.repository';
import { invoices, payments } from './finance-metrics.repository';
import { clients, deals, leads, quotes } from './sales-scope.repository';
import { serviceLines } from './billing-service-projection.repository';
import { paymentProjectOptions } from './payment-project-scope.repository';
import { approvalQueueKey, approvalQueueLabels } from './approval-queue-filters.repository';
import { managementExceptionLabels } from './management-exceptions.repository';
import { costingCoverage } from './project-cost-reports.repository';
import { projectRiskLabels } from './project-risk-projections.repository';
import { supportAgeLabels, supportWorkLabels, tickets } from './support-metrics.repository';
import { rosterLabels } from './workforce-availability.repository';
import { people } from './workforce-scope.repository';

export type Options = { id: string; name: string }[];
export type LookupWindow = { search?: string; skip: number; take: number; employeeDepartment?: string };
const firstPage: LookupWindow = { skip: 0, take: 80 };
const statuses: Record<string, Record<string, string>> = {
  'sales-staff-quotes': QuotationStatus, sales: LeadStatus, deals: DealStatus, clients: RecordStatus, quotations: QuotationStatus, projects: ProjectStatus, tasks: TaskStatus,
  'work-logs': ExecutionReviewStatus, courses: TrainingBatchStatus, internships: TrainingBatchStatus, employees: RecordStatus,
  attendance: AttendanceStatus, 'attendance-corrections': AttendanceStatus, leave: LeaveRequestStatus, 'workforce-roster': LeaveRequestStatus, billing: BillingStatus, payments: PaymentStatus, support: SupportStatus, 'support-age': SupportStatus, 'support-work': SupportStatus,
  notifications: NotificationDeliveryState, OfferingType,
};

export async function filterOptions(context: QueryContext, report: string, key: FilterKey, id?: string, window = firstPage): Promise<Options> {
  const { search } = window;
  const pagination = { skip: id ? 0 : window.skip, take: id ? 1 : window.take };
  const matches = (value: string, name: string) => id ? value === id : !search || name.toLowerCase().includes(search.toLowerCase());
  const option = (value: string) => ({ id: value, name: value.replaceAll('_', ' ') });
  if (report === 'notifications' && ['module', 'channel', 'eventType'].includes(key)) {
    const choices = key === 'module' ? modules : key === 'channel' ? Object.values(NotificationChannel) : eventTypes;
    return choices.map(value => key === 'eventType' ? { id: value, name: eventLabel(value) } : option(value))
      .filter(value => matches(value.id, value.name)).slice(pagination.skip, pagination.skip + pagination.take);
  }
  if (report === 'deals' && key === 'part') {
    const parsed = id ? attributionPart(id) : null;
    return parsed ? [{ id: id!, name: attributionParts.find(item => item.id === parsed.mode)!.name }]
      : attributionParts.filter(item => matches(item.id, item.name));
  }
  if (report === 'sales-staff-leads' && key === 'part') return ['CONVERTED'].map(option).filter(item => matches(item.id, item.name));
  if ((report === 'sales-staff-quotes' || report === 'quotations') && key === 'part') {
    const currencies = await context.tx.quotationRevision.groupBy({ by: ['currency'], where: await quotes({ ...context, filters: {} }) });
    return currencies.map(row => option(row.currency)).filter(item => matches(item.id, item.name));
  }
  if (report === 'training-staff' && key === 'part') return [
    'ASSIGNMENTS', 'UPCOMING', 'SESSIONS', 'ATTENDANCE', 'EVALUATIONS', 'TASKS', 'RECORDED_WORK', 'APPROVED_WORK',
  ].map(option).filter(item => matches(item.id, item.name));
  if (report === 'workforce-roster' && key === 'part') return Object.entries({ ...rosterLabels,
    ATTENDANCE: 'With an attendance record', WFH: 'With approved WFH', OVERTIME: 'With approved overtime',
  }).filter(([value, label]) => matches(value, label)).map(([id, name]) => ({ id, name }));
  if (['support-age', 'support-work'].includes(report) && key === 'part') return Object.entries(report === 'support-age' ? supportAgeLabels : supportWorkLabels)
    .filter(([value, label]) => matches(value, label)).map(([id, name]) => ({ id, name }));
  if (report === 'eligible-approvals' && key === 'part') return approvalQueueLabels
    .map(name => ({ id: approvalQueueKey(name), name })).filter(item => matches(item.id, item.name));
  if (report === 'management-exceptions' && key === 'part') return Object.entries(managementExceptionLabels)
    .filter(([value, label]) => matches(value, label)).map(([id, name]) => ({ id, name }));
  if ((report === 'project-costs' || report === 'project-profitability') && key === 'part')
    return Object.entries(costingCoverage).filter(([value, label]) => matches(value, label)).map(([id, name]) => ({ id, name }));
  if (report === 'project-risks' && key === 'part') return Object.entries(projectRiskLabels)
    .filter(([value, label]) => matches(value, label)).map(([id, name]) => ({ id, name }));
  const parts: Record<string, string[]> = {
    'my-leave-records': ['PENDING', 'UPCOMING', 'BALANCES'],
    'my-training-records': ['COURSE', 'INTERNSHIP', 'UPCOMING'],
    'training-work': ['TASKS', 'LOGS', 'APPROVED'],
    'training-eligibility': ['CERTIFICATE', 'READY'],
    attendance: ['LATE_CURRENT_POLICY'],
    'project-records': ['MANUAL', 'MILESTONES', 'TASKS'],
  };
  if (key === 'part' && parts[report]) return parts[report].map(option).filter(item => matches(item.id, item.name));
  if (report === 'personal-performance' && key === 'part') return [
    'TASKS', 'ON_TIME_TASKS', 'ATTENDANCE', 'ON_TIME_ATTENDANCE', 'RECORDED_WORK', 'APPROVED_WORK',
  ].map(option).filter(item => matches(item.id, item.name));
  if (key === 'agingBucket') {
    const policy = await context.tx.paymentPolicy.findUniqueOrThrow({ where: { id: 1 }, select: { configuration: true } });
    const [first, second, third] = parsePolicyConfig(policy.configuration).agingBuckets;
    return ['CURRENT', `1-${first}`, `${first + 1}-${second}`, `${second + 1}-${third}`, `${third}+`]
      .map(option).filter(item => matches(item.id, item.name));
  }
  if (key === 'status' || key === 'leadSource' || key === 'serviceType' ) {
    return Object.values(key === 'leadSource' ? LeadSource : key === 'serviceType' ? OfferingType : statuses[report] ?? (report.startsWith('payment-') ? PaymentStatus : report.startsWith('project-') ? ProjectStatus : report.startsWith('training-') ? TrainingBatchStatus : report.startsWith('sales-') ? LeadStatus : {}))
       .map(option).filter(value => matches(value.id, value.name)).slice(pagination.skip, pagination.skip + pagination.take);
  }
  const c = { ...context, filters: {}, personal: context.personal || report === 'personal-performance' };
  if (report === 'personal-performance') report = 'work-logs';
  const { tx } = c;
  const named = { select: { id: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }], ...pagination } as const;
  const name = id || !search ? undefined : { contains: search };
  const choice = { id, name, ...(key === 'employee' ? { userType: { code: 'EMPLOYEE' }, authenticationRetiredAt: null, deletedAt: null,
    departments: window.employeeDepartment ? { some: { departmentId: window.employeeDepartment } } : undefined } : {}) };
  const user = (where: Prisma.UserWhereInput) => tx.user.findMany({ ...named, orderBy: [...named.orderBy], where: { AND: [choice, where] } });
  const dept = (where: Prisma.DepartmentWhereInput) => tx.department.findMany({ ...named, orderBy: [...named.orderBy], where: { ...where, id, name } });
  const client = async (where: Prisma.ClientWhereInput) => (await tx.client.findMany({ where: { AND: [where, { id, displayName: name }] },
    select: { id: true, displayName: true }, orderBy: [{ displayName: 'asc' }, { id: 'asc' }], ...pagination }))
    .map(row => ({ id: row.id, name: row.displayName }));
  const offering = async (where: Prisma.ServiceOfferingWhereInput) => (await tx.serviceOffering.findMany({ where: { ...where, id, title: name },
    select: { id: true, title: true }, orderBy: [{ title: 'asc' }, { id: 'asc' }], ...pagination })).map(row => ({ id: row.id, name: row.title }));
  const plan = async (where: Prisma.OfferingPlanWhereInput) => (await tx.offeringPlan.findMany({ where: { ...where, id, title: name },
    select: { id: true, title: true }, orderBy: [{ title: 'asc' }, { id: 'asc' }], ...pagination })).map(row => ({ id: row.id, name: row.title }));
  if (key === 'method' && (report === 'payments' || report.startsWith('payment-'))) {
    const rows = await tx.paymentRecord.groupBy({ by: ['methodKind'], where: await payments(c), orderBy: { methodKind: 'asc' } });
    return rows.map(row => option(row.methodKind)).filter(item => matches(item.id, item.name))
      .slice(pagination.skip, pagination.skip + pagination.take);
  }
  if (report === 'sales' || report.startsWith('sales-') && report !== 'sales-staff-quotes') {
    const some = await leads(c);
    if (key === 'employee') return user({ assignedLeads: { some } });
    if (key === 'department') return dept({ leads: { some } });
    if (key === 'serviceCategory') return tx.serviceCategory.findMany({ ...named, orderBy: [...named.orderBy], where: { id, name, leads: { some } } });
    if (key === 'offering') return offering({ leads: { some } });
    if (key === 'plan') return plan({ leads: { some } });
  }
  if (report === 'deals') {
    const some = await deals(c);
    if (key === 'employee' || key === 'department') {
      const { atConfirmation } = await confirmationCohort(c, some, c.period.timestamps);
      const field = key === 'employee' ? 'assignedToId' : 'departmentId';
      const historical = [...new Set([...atConfirmation.values()].flatMap(owner => string(owner[field]) || []))];
      return key === 'employee' ? user({ OR: [{ assignedDeals: { some } }, { id: { in: historical } }] })
        : dept({ OR: [{ deals: { some } }, { id: { in: historical } }] });
    }
    if (key === 'client') return client({ AND: [await clients(c), { deals: { some } }] });
    if (key === 'serviceCategory') return tx.serviceCategory.findMany({ ...named, orderBy: [...named.orderBy], where: { id, name, deals: { some } } });
    if (key === 'offering') return offering({ deals: { some } });
    if (key === 'plan') return plan({ deals: { some } });
  }
  if (report === 'clients') {
    const some = await clients(c);
    if (key === 'department') return dept({ businessClients: { some } });
    if (key === 'client') return client(some);
  }
  if (report === 'quotations' || report === 'sales-staff-quotes') {
    const revision = await quotes(c);
    const some = revision.quotation as Prisma.QuotationWhereInput;
    if (key === 'offering') return offering({ quotationItems: { some: { revision, selected: true } } });
    if (key === 'plan') return plan({ quotationItems: { some: { revision, selected: true } } });
    if (key === 'serviceCategory') return tx.serviceCategory.findMany({ ...named, orderBy: [...named.orderBy],
      where: { id, name, offerings: { some: { quotationItems: { some: { revision, selected: true } } } } } });
    if (key === 'employee') return user({ quotedAssignments: { some } });
    if (key === 'department') return dept({ quotations: { some } });
    if (key === 'client') return client({ AND: [await clients(c), { quotations: { some } }] });
  }
  if (report === 'projects' || ['project-costs', 'project-profitability', 'project-records', 'project-risks', 'project-hours'].includes(report)) {
    const permissions = report === 'project-costs' ? ['execution_projects.view_costing'] : report === 'project-profitability'
      ? ['execution_projects.view_costing', 'execution_projects.view_profitability', 'execution_projects.view_commercial'] : [];
    const some = await projects(c, ...permissions);
    if (key === 'employee') return user({ OR: [{ projectsManaged: { some } }, { projectsResponsible: { some } },
      { projectMemberships: { some: { project: some, activeSlot: 1 } } }] });
    if (key === 'department') return dept({ projects: { some } });
    if (key === 'client') return client({ AND: [await clients(c), { projects: { some } }] });
    if (key === 'project') return tx.project.findMany({ ...named, orderBy: [...named.orderBy], where: { AND: [some, { id, name }] } });
  }
  if (report === 'tasks' || report === 'work-logs') {
    const task = report === 'tasks' ? await tasks(c) : undefined;
    const log = report === 'work-logs' ? await work(c) : undefined;
    const link = task ? { tasks: { some: task } } : { workLogs: { some: log } };
    if (key === 'employee') return user(task ? { assignedTasks: { some: task } } : { executionWorkLogs: { some: log } });
    if (key === 'department') return dept(task ? { tasks: { some: task } } : { executionWorkLogs: { some: log } });
    if (key === 'project') return tx.project.findMany({ ...named, orderBy: [...named.orderBy],
      where: { AND: [await projects(c), { id, name, ...link }] } });
    if (key === 'batch') return tx.trainingBatch.findMany({ ...named, orderBy: [...named.orderBy],
      where: { AND: [await batches(c), { id, name, ...link }] } });
  }
  if (report === 'courses' || report === 'internships' || report.startsWith('training-')) {
    const kind = report === 'courses' || report === 'training-course-fees' ? 'COURSE'
      : ['internships', 'training-internship-fees', 'training-stipends'].includes(report) ? 'INTERNSHIP' : undefined;
    const permissions = report === 'training-stipends' ? ['execution_training.stipend_view']
      : report.endsWith('-fees') ? ['execution_training.commercial'] : [];
    if (key === 'client' && kind && permissions.length) {
      if (!c.grants.can('clients.view')) return [];
      const enrollment = await financialTrainingEnrollment(c, kind, report === 'training-stipends');
      return client({ AND: [await c.access.client(tx, c.actor), { trainingEnrollments: { some: enrollment } }] });
    }
    const some = await batches(c, kind, ...permissions);
    if (key === 'employee') return user({ OR: [{ coordinatedTrainingBatches: { some } },
      { trainingTrainerAssignments: { some: { batch: some, activeSlot: 1 } } }] });
    if (key === 'department') return dept({ trainingBatches: { some } });
    if (key === 'offering') return offering({ trainingBatches: { some } });
    if (key === 'plan') return plan({ trainingBatches: { some } });
    if (key === 'batch') return tx.trainingBatch.findMany({ ...named, orderBy: [...named.orderBy], where: { AND: [some, { id, name }] } });
  }
  if (['employees', 'attendance', 'attendance-corrections', 'leave', 'leave-balances', 'workforce-roster'].includes(report)) {
    const permission = report === 'employees' ? 'users.view' : report === 'attendance' ? 'attendance.view'
      : report === 'attendance-corrections' ? 'attendance.review_correction' : report === 'leave-balances' ? 'leave.view_balances' : 'leave.view_requests';
    const where = await people(c, permission);
    if (key === 'employee') return user(where);
    if (key === 'department') return dept({ users: { some: { user: where } } });
  }
  if (report === 'billing' && (key === 'offering' || key === 'serviceCategory')) {
    const unique = new Map<string, string>();
    for await (const line of serviceLines(c, await invoices(c))) {
      const item = key === 'offering' ? line.offering : line.category;
      if (item && matches(item.id, item.name)) unique.set(item.id, item.name);
    }
    return [...unique].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
      .slice(pagination.skip, pagination.skip + pagination.take);
  }
  if (report === 'billing' && key === 'client') return client({ billingInvoices: { some: await invoices(c) } });
  if (report === 'billing' && key === 'project') {
    const invoice = await invoices(c);
    return tx.project.findMany({ ...named, orderBy: [...named.orderBy], where: { AND: [await projects(c), { id, name,
      billingAgreement: { lines: { some: { claims: { some: { invoice } } } } } }] } });
  }
  if ((report === 'payments' || report.startsWith('payment-')) && key === 'client') return client({ paymentRecords: { some: await payments(c) } });
  if ((report === 'payments' || report.startsWith('payment-')) && key === 'project')
    return paymentProjectOptions(c, id, name, pagination);
  if (['support', 'support-age', 'support-work'].includes(report)) {
    const some = await tickets(c);
    if (key === 'employee') return user({ supportAssigned: { some } });
    if (key === 'department') return dept({ supportTickets: { some } });
    if (key === 'priority') return tx.supportPriority.findMany({ ...named, orderBy: [...named.orderBy],
      where: { id, name, tickets: { some } } });
    if (key === 'supportCategory') return tx.supportCategory.findMany({ ...named, orderBy: [...named.orderBy],
      where: { id, name, categoryTickets: { some } } });
    if (key === 'client') {
      if (!c.grants.can('clients.view')) return [];
      return client({ AND: [await clients(c), { supportTickets: { some } }] });
    }
  }
  return [];
}

export async function validateFilters(c: QueryContext, report: string, supported: FilterKey[]) {
  for (const [rawKey, id] of Object.entries(c.filters)) {
    const key = rawKey as FilterKey;
    if (!supported.includes(key) || !(await filterOptions(c, report, key, id)).length)
      throw new BadRequestException('The selected ' + key + ' filter is unavailable.');
  }
}
