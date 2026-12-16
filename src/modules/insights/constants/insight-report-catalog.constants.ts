import type { Section, FilterKey } from '../types/insight-contract.types';
import { hasOperationalApprovals } from '../repositories/operational-approvals.repository';
import type { Grants } from '../services/insight-access.service';

type Entry = {
  key: string; label: string; permission: string[]; filters: FilterKey[]; section: Section;
  snapshot?: true; exportPermission?: string; link?: string;
};
const baseReports: Entry[] = [
  { key: 'sales', label: 'Sales · Leads', permission: ['leads.view'], section: 'sales',
    filters: ['employee', 'department', 'serviceType', 'serviceCategory', 'offering', 'plan', 'leadSource', 'status'], link: '/leads' },
  { key: 'deals', label: 'Sales · Deals', permission: ['deals.view'], section: 'sales',
    filters: ['employee', 'department', 'client', 'serviceType', 'serviceCategory', 'offering', 'plan', 'status', 'part'], link: '/deals' },
  { key: 'clients', label: 'Clients', permission: ['clients.view'], section: 'sales',
    filters: ['department', 'client', 'status'], link: '/clients' },
  { key: 'quotations', label: 'Quotations', permission: ['quotations.view'], section: 'sales', snapshot: true,
    filters: ['employee', 'department', 'client', 'status', 'serviceType', 'serviceCategory', 'offering', 'plan', 'part'], link: '/quotations' },
  { key: 'projects', label: 'Projects', permission: ['execution_projects.view'], section: 'development', snapshot: true,
    filters: ['employee', 'department', 'client', 'project', 'status'], link: '/execution/projects' },
  { key: 'tasks', label: 'Tasks', permission: ['tasks.view'], section: 'development', snapshot: true,
    filters: ['employee', 'department', 'project', 'batch', 'status'] },
  { key: 'work-logs', label: 'Work History', permission: ['work_logs.view'], section: 'development',
    filters: ['employee', 'department', 'project', 'batch', 'status'], link: '/execution/work-logs' },
  { key: 'courses', label: 'Courses', permission: ['execution_training.view'], section: 'training', snapshot: true,
    filters: ['employee', 'department', 'offering', 'plan', 'batch', 'status'], link: '/execution/courses' },
  { key: 'internships', label: 'Internships', permission: ['execution_training.view'], section: 'training', snapshot: true,
    filters: ['employee', 'department', 'offering', 'plan', 'batch', 'status'], link: '/execution/internships' },
  { key: 'employees', label: 'Employees', permission: ['users.view'], section: 'hr', snapshot: true,
    filters: ['employee', 'department', 'status'], link: '/users' },
  { key: 'attendance', label: 'Attendance', permission: ['attendance.view'], section: 'hr',
    filters: ['employee', 'department', 'status', 'part'] },
  { key: 'leave', label: 'Leave', permission: ['leave.view_requests'], section: 'hr',
    filters: ['employee', 'department', 'status'] },
  { key: 'billing', label: 'Billing', permission: ['billing.view', 'billing.reports', 'clients.view'], section: 'finance',
    filters: ['client', 'project', 'status', 'offering', 'serviceCategory'], exportPermission: 'billing.export', link: '/finance/reports' },
  { key: 'payments', label: 'Payments', permission: ['payments.view', 'payments.reports', 'clients.view'], section: 'finance',
    filters: ['client', 'project', 'status', 'method'], exportPermission: 'payments.export', link: '/finance/collection-reports' },
  { key: 'support', label: 'Support', permission: ['support_tickets.view', 'support_tickets.reports'], section: 'support',
    filters: ['employee', 'department', 'client', 'status', 'supportCategory', 'priority'], exportPermission: 'support_tickets.export', link: '/support/reports' },
  { key: 'notifications', label: 'Notifications', permission: ['notification_center.history'], section: 'notifications',
    filters: ['status', 'module', 'channel', 'eventType'], link: '/notification-admin/history' },
];
const supportReports = baseReports.find(report => report.key === 'support')!;
const paymentReports = baseReports.find(report => report.key === 'payments')!;
const aging = { ...paymentReports, filters: ['client', 'agingBucket'] as FilterKey[], snapshot: true as const };
export const reports: Entry[] = [...baseReports,
  { ...supportReports, key: 'support-age', label: 'Open Ticket Age', snapshot: true, filters: [...supportReports.filters, 'part'] },
  { ...supportReports, key: 'support-work', label: 'Linked Support Work', filters: [...supportReports.filters, 'part'] },
  { key: 'project-risks', label: 'Project Risks', permission: ['execution_projects.view'],
    filters: ['employee', 'department', 'client', 'project', 'status', 'part'], section: 'development', snapshot: true },
  { key: 'project-hours', label: 'Project Estimates and Actual Hours', permission: ['execution_projects.view', 'work_logs.view'],
    filters: ['employee', 'department', 'client', 'project', 'status'], section: 'development', snapshot: true },
  { ...aging, key: 'payment-aging', label: 'Outstanding and Aging' },
  { ...aging, key: 'payment-overdue', label: 'Overdue Invoices' },
  { ...paymentReports, key: 'payment-pending', label: 'Pending Payment Records', snapshot: true },
  { ...paymentReports, key: 'payment-cheques', label: 'Cheque Status and Holds', snapshot: true },
  { ...paymentReports, key: 'payment-advances', label: 'Advances and Unused Payment Amounts', filters: ['client', 'project', 'method'] },
  { ...paymentReports, key: 'payment-statements', label: 'Client Statements and Portfolio Balances', filters: ['client'] },
  { ...paymentReports, key: 'payment-adjustments', label: 'Refunds and Reversals', filters: ['client'] },
  { key: 'my-leave-records', label: 'My Leave Requests and Balances', permission: ['leave.apply'],
    filters: ['part'], section: 'my-work', snapshot: true },
  { key: 'my-training-records', label: 'My Assigned Training Records', permission: ['execution_training.view'],
    filters: ['part'], section: 'my-work', snapshot: true },
  { key: 'personal-performance', label: 'My Performance Records', permission: ['work_logs.view'],
    filters: ['project', 'batch', 'part'], section: 'my-work' },
  { key: 'attendance-corrections', label: 'Attendance Corrections', permission: ['attendance.view', 'attendance.review_correction'],
    filters: ['employee', 'department', 'status'], section: 'hr', snapshot: true },
  { key: 'workforce-roster', label: 'Workforce Availability', permission: ['leave.view_requests'],
    filters: ['employee', 'department', 'status', 'part'], section: 'hr', snapshot: true },
  { key: 'leave-balances', label: 'Leave Balances', permission: ['leave.view_balances'],
    filters: ['employee', 'department'], section: 'hr', snapshot: true },
  { key: 'project-records', label: 'Project Progress and Related Records', permission: ['execution_projects.view'],
    filters: ['employee', 'department', 'client', 'project', 'status', 'part'], section: 'development', snapshot: true },
  { key: 'project-costs', label: 'Recorded Project Costs', permission: ['execution_projects.view', 'execution_projects.view_costing'],
    filters: ['employee', 'department', 'client', 'project', 'status', 'part'], section: 'development', snapshot: true },
  { key: 'project-profitability', label: 'Recorded Project Profitability',
    permission: ['execution_projects.view', 'execution_projects.view_costing', 'execution_projects.view_profitability', 'execution_projects.view_commercial'],
    filters: ['employee', 'department', 'client', 'project', 'status', 'part'], section: 'development', snapshot: true },
  { key: 'sales-staff-leads', label: 'Sales Staff Lead Cohort', permission: ['leads.view'],
    filters: ['employee', 'department', 'serviceType', 'serviceCategory', 'offering', 'plan', 'leadSource', 'part'], section: 'sales' },
  { key: 'sales-staff-quotes', label: 'Sales Staff Quotation Cohort', permission: ['quotations.view'],
    filters: ['employee', 'department', 'client', 'serviceType', 'serviceCategory', 'offering', 'plan', 'status', 'part'], section: 'sales' },
  { key: 'sales-followups', label: 'Pending Lead Follow-ups', permission: ['leads.view'],
    filters: ['employee', 'department', 'serviceType', 'serviceCategory', 'offering', 'plan', 'leadSource', 'status'],
    section: 'sales', snapshot: true },
  { key: 'sales-outcomes', label: 'Lost Leads and Deal Cancellations', permission: ['leads.view'],
    filters: ['employee', 'department', 'serviceType', 'serviceCategory', 'offering', 'plan', 'leadSource', 'status'], section: 'sales' },
  { key: 'management-exceptions', label: 'Items That Need Attention', permission: [],
    filters: ['part'], section: 'management' },
  { key: 'eligible-approvals', label: 'Eligible Approvals', permission: [],
    filters: ['part'], section: 'management', snapshot: true },
  { key: 'training-work', label: 'Training Tasks and Work History', permission: ['execution_training.view'],
    filters: ['employee', 'department', 'offering', 'plan', 'batch', 'status', 'part'], section: 'training' },
  { key: 'training-batches', label: 'Training Batch Portfolio', permission: ['execution_training.view'],
    filters: ['employee', 'department', 'offering', 'plan', 'batch', 'status'], section: 'training', snapshot: true },
  { key: 'training-eligibility', label: 'Training Completion Eligibility', permission: ['execution_training.view'],
    filters: ['employee', 'department', 'offering', 'plan', 'batch', 'status', 'part'], section: 'training', snapshot: true },
  { key: 'training-staff', label: 'Trainer and Mentor Records', permission: ['execution_training.view'],
    filters: ['employee', 'department', 'offering', 'plan', 'batch', 'status', 'part'], section: 'training' },
  { key: 'training-activity', label: 'Training Activity', permission: ['execution_training.view'],
    filters: ['employee', 'department', 'offering', 'plan', 'batch', 'status'], section: 'training' },
  { key: 'training-course-fees', label: 'Course Contractual Fees', permission: ['execution_training.view', 'execution_training.commercial'],
    filters: ['employee', 'department', 'offering', 'plan', 'batch', 'client', 'status'], section: 'training' },
  { key: 'training-internship-fees', label: 'Internship Contractual Fees', permission: ['execution_training.view', 'execution_training.commercial'],
    filters: ['employee', 'department', 'offering', 'plan', 'batch', 'client', 'status'], section: 'training' },
  { key: 'training-stipends', label: 'Stipends and Disbursements', permission: ['execution_training.view', 'execution_training.stipend_view'],
    filters: ['employee', 'department', 'offering', 'plan', 'batch', 'client', 'status'], section: 'training', snapshot: true },
];
export const reportByKey = new Map(reports.map(report => [report.key, report]));
export const reportAllowed = (report: Entry, grants: Grants) =>
  report.key === 'my-leave-records' ? grants.can('leave.apply') && !grants.denied('leave.view_requests') :
  report.key === 'management-exceptions' ? grants.scope('notification_center.history') === 'ALL' ||
    ['execution_projects.view', 'tasks.view', 'attendance.view', 'support_tickets.reports', 'payments.reports'].some(grants.can) :
    report.key === 'eligible-approvals' ? hasOperationalApprovals(grants) ||
    ['leave.approve', 'work_logs.review', 'quotations.approve', 'billing.approve'].some(grants.can) : report.key === 'notifications' ? grants.scope('notification_center.history') === 'ALL' : report.permission.every(grants.can);

export const sourceReport: Record<string, string> = {
  leads: 'sales', deals: 'deals', clients: 'clients', quotes: 'quotations', projects: 'projects', costs: 'projects',
  tasks: 'tasks', work: 'work-logs', training: 'courses', trainingFinance: 'courses', employees: 'employees',
  attendance: 'attendance', leave: 'leave', leaveBalances: 'leave-balances', billing: 'billing', payments: 'payments',
  support: 'support', notifications: 'notifications',
};
