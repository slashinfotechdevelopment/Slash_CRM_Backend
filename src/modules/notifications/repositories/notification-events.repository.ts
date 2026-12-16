import { notificationEventLabel } from '../utils/notification-wording.util';
import type { NotificationDelivery, Prisma } from '../../../generated/prisma/client';

const transactional = [
  "leads.created",
  "leads.assigned",
  "leads.reassigned",
  "deals.confirmed",
  "deals.completed",
  "deals.cancelled",
  "clients.assigned",
  "clients.reassigned",
  "tasks.assigned",
  "tasks.completed",
  "work_logs.submitted",
  "work_logs.approved",
  "work_logs.rejected",
  "work_logs.correction_requested",
  "attendance.correction_status",
  "leave.requested",
  "leave.approved",
  "leave.rejected",
  "leave.cancelled",
  "projects.assigned",
  "projects.status_changed",
  "training.enrolled",
  "training.completed",
  "quotations.approval_required",
  "quotations.approved",
  "quotations.rejected",
  "quotations.accepted",
  "agreements.registered",
  "billing.approval_required",
  "billing.invoice_issued",
  "payments.verification_required",
  "payments.approved",
  "payments.receipt_generated",
  "payments.cheque_bounced",
  "payments.refund_status"
] as const;

export const reminders = [
  "leads.followup_due",
  "tasks.due",
  "projects.milestone_due",
  "attendance.missing_checkout",
  "training.upcoming_session",
  "quotations.expiry",
  "billing.payment_due",
  "quotations.approval_reminder",
  "billing.approval_reminder",
  "payments.approval_reminder"
] as const;
export const supportKinds: Record<string, string> = {
  CREATED: 'support.created',
  ASSIGNED: 'support.assigned',
  REASSIGNED: 'support.reassigned',
  CUSTOMER_REPLIED: 'support.customer_replied',
  EMPLOYEE_REPLIED: 'support.public_reply',
  RESOLVED: 'support.resolved',
  CLOSED: 'support.closed',
  REOPENED: 'support.reopened',
};
export const eventTypes: readonly string[] = [...transactional, ...reminders, ...Object.values(supportKinds)];
export const modules = [...new Set(eventTypes.map(kind => kind.split('.')[0]))];
export const allowedConditions: Record<string, string[]> = {
  'leads.created': ['NEW', 'CONTACTED', 'QUALIFIED', 'UNQUALIFIED', 'CONVERTED', 'LOST'],
  'attendance.correction_status': ['APPROVED', 'REJECTED', 'CANCELLED'],
  'projects.status_changed': ['DRAFT', 'PLANNED', 'IN_PROGRESS', 'ON_HOLD', 'IN_REVIEW', 'COMPLETED', 'CANCELLED', 'CLOSED'],
};

export type EventRef = {
  id: string;
  kind: string;
  module: string;
  recordId: string;
  sourceId: string | null;
  occurredAt: Date;
  context: Prisma.JsonValue;
};

export function deliveryEvent(delivery: Pick<NotificationDelivery, 'eventId' | 'eventType' | 'module' | 'recordId' | 'sourceId' | 'context' | 'eventAt'>): EventRef {
  return { id: delivery.eventId, kind: delivery.eventType, module: delivery.module, recordId: delivery.recordId,
    sourceId: delivery.sourceId, occurredAt: delivery.eventAt, context: delivery.context };
}

export function contextRecord(value: Prisma.JsonValue) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

export const eventLabel = notificationEventLabel;
