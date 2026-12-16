import type { WidgetDefinition } from '../types/insight-contract.types';
import type { QueryContext } from './insight-query.util';

const targets: Record<string, string> = {
  'approvals.eligible': 'eligible-approvals', 'approvals.leave': 'eligible-approvals',
  'leads.overview': 'sales', 'leads.conversion': 'sales', 'leads.sources': 'sales', 'leads.personal': 'sales',
  'leads.pipeline': 'sales', 'leads.followups': 'sales-followups', 'leads.lost': 'sales-outcomes',
  'deals.confirmed': 'deals', 'deals.overview': 'deals', 'deals.personal': 'deals', 'deals.trend': 'deals',
  'deals.employee': 'deals', 'deals.department': 'deals', 'deals.service': 'deals',
  'clients.acquisition': 'clients', 'quotes.overview': 'quotations',
  'projects.progress': 'project-records', 'projects.risks': 'project-risks', 'projects.estimates': 'project-hours', 'projects.milestones': 'project-records',
  'projects.deliverables': 'project-records', 'projects.changes': 'project-records',
  'projects.overview': 'projects', 'projects.personal': 'projects', 'projects.deadlines': 'projects',
  'tasks.overview': 'tasks', 'tasks.queue': 'tasks', 'tasks.workload': 'tasks',
  'work.hours': 'work-logs', 'work.personal': 'work-logs', 'work.performance': 'work-logs',
  'training.course': 'courses', 'training.internship': 'internships',
  'training.overview': 'training-batches', 'training.states': 'training-batches',
  'training.enrollment': 'training-batches', 'training.capacity': 'training-batches', 'training.trend': 'training-batches',
  'training.eligibility': 'training-eligibility',
  'training.trainers': 'training-staff', 'training.mentors': 'training-staff',
  'training.sessions': 'training-activity', 'training.attendance': 'training-activity',
  'training.syllabus': 'training-activity', 'training.activities': 'training-activity', 'training.upcoming': 'training-activity',
  'trainingFinance.course': 'training-course-fees', 'trainingFinance.internship': 'training-internship-fees',
  'employees.overview': 'employees', 'employees.department': 'employees', 'employees.distribution': 'employees',
  'leaveBalances.balance': 'leave-balances', 'attendance.corrections': 'attendance-corrections',
  'attendance.hours': 'attendance', 'attendance.today': 'attendance', 'attendance.presence': 'attendance', 'attendance.missing': 'attendance',
  'attendance.trend': 'attendance',
  'leave.personal': 'my-leave-records', 'training.personal': 'my-training-records',
  'leave.available': 'workforce-roster', 'leave.overview': 'leave', 'leave.current': 'leave', 'leave.upcoming': 'leave',
  'costs.recorded': 'project-costs', 'costs.profit': 'project-profitability', 'trainingFinance.stipend': 'training-stipends',
  'billing.register': 'billing', 'billing.states': 'billing', 'billing.gst': 'billing', 'billing.trend': 'billing',
  'billing.adjustments': 'billing', 'billing.services': 'billing',
  'payments.collections': 'payments', 'payments.methods': 'payments',
  'payments.advances': 'payment-advances', 'payments.statement': 'payment-statements',
  'payments.pending': 'payment-pending', 'payments.cheques': 'payment-cheques',
  'payments.outstanding': 'payment-aging', 'payments.aging': 'payment-aging',
  'payments.overdue': 'payment-overdue', 'payments.refunds': 'payment-adjustments',
  'support.personal': 'support', 'support.overview': 'support', 'support.open': 'support',
  'support.closed': 'support', 'support.distribution': 'support', 'support.workload': 'support',
  'support.unassigned': 'support', 'support.age': 'support-age', 'support.response': 'support',
  'support.resolution': 'support', 'support.reopen': 'support', 'support.clients': 'support',
  'support.trend': 'support', 'support.links': 'support-work',
  'notifications.events': 'notifications', 'notifications.deliveries': 'notifications',
  'notifications.pending': 'notifications', 'notifications.processing': 'notifications',
  'notifications.in-app': 'notifications', 'notifications.smtp': 'notifications',
  'notifications.failed': 'notifications', 'notifications.retry': 'notifications',
  'notifications.suppressed': 'notifications', 'notifications.uncertain': 'notifications',
  'notifications.attempts': 'notifications',
};
export const widgetReport = (widget: WidgetDefinition, training?: QueryContext['training']) => {
  if (widget.source === 'training' && training) {
    if (widget.measure === 'course' && training === 'internships' || widget.measure === 'internship' && training === 'courses')
      return undefined;
    if (['course', 'internship'].includes(widget.measure)) return training;
  }
  if (widget.key === 'management.management-attention-and-approvals') return undefined;
  if (widget.key === 'my-work.my-performance') return 'personal-performance';
  return targets[widget.source + '.' + widget.measure];
};

const contributionReports: Record<string, string[]> = {
  'deals.employee': ['sales-staff-leads', 'sales-staff-quotes'],
  'deals.department': ['sales-staff-leads', 'sales-staff-quotes'],
  'approvals.eligible': ['eligible-approvals', 'management-exceptions'],
  'training.overview': ['training-work'],
};

export function acceptsWidgetReport(widget: WidgetDefinition, key: string, training?: QueryContext['training']) {
  return widgetReport(widget, training) === key || contributionReports[widget.source + '.' + widget.measure]?.includes(key) === true;
}
