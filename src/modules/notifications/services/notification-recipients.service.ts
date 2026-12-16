import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { BillingAccessService } from '../../billing/services/billing-access.service';
import { CatalogAccessService } from '../../catalog/services/catalog-access.service';
import { PaymentAccessService } from '../../payments/services/payment-access.service';
import { QuotationApprovalPolicyService } from '../../quotations/services/quotation-approval-policy.service';
import type { NotificationRecipientKind, NotificationRule } from '../../../generated/prisma/client';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { type RecipientRule, permission } from '../utils/notification-config-input.util';
import { type EventRef } from '../repositories/notification-events.repository';
import { NotificationRecordAccessService } from './notification-record-access.service';
import { type RecordContext, uniqueIds } from './notification-records.service';

export const activeUser = { status: 'ACTIVE', deletedAt: null, authenticationRetiredAt: null,
  userType: { code: { in: (['EMPLOYEE', 'SUPER_ADMIN'] as string[]) }, status: 'ACTIVE' } } as const;
export type Recipient = { id: string; kind: NotificationRecipientKind };
const userRecipient = (id: string): Recipient => ({ id, kind: 'USER' });

@Injectable()
export class NotificationRecipientsService {
  constructor(private readonly grants: CatalogAccessService, private readonly records: NotificationRecordAccessService,
    private readonly quoteApproval: QuotationApprovalPolicyService, private readonly billing: BillingAccessService, private readonly payments: PaymentAccessService) {}

  async resolve(tx: Tx, event: EventRef, context: RecordContext, rule: NotificationRule) {
    const output = new Map<string, Recipient>();
    for (const strategy of rule.recipients as RecipientRule[]) {
      for (const row of await this.ids(tx, event, context, strategy)) output.set(row.kind + ':' + row.id, row);
    }
    const available: Recipient[] = [];
    for (const candidate of output.values()) {
      if (await this.eligible(tx, candidate, event, context)) available.push(candidate);
    }
    return available;
  }

  async eligible(tx: Tx, candidate: Recipient, event: EventRef, context: RecordContext) {
    if (candidate.kind === 'CONTACT') {
      return event.module === 'support' && candidate.id === context.contactId && !!context.clientId &&
        !!await tx.clientContact.count({ where: { id: candidate.id, clientId: context.clientId,
          status: 'ACTIVE', deletedAt: null, email: { not: null }, client: { status: 'ACTIVE', deletedAt: null } } });
    }
    if (candidate.kind === 'PARTICIPANT') {
      return event.module === 'training' && Boolean(context.participantIds?.includes(candidate.id)) &&
        Boolean(await tx.trainingParticipant.count({ where: { id: candidate.id, email: { not: null } } }));
    }
    const actor = await this.actor(tx, candidate.id);
    if (!actor) return false;
    try { await this.grants.resolve(tx, actor, permission.view, 'execution'); }
    catch (error) { if (error instanceof ForbiddenException) return false; throw error; }
    return this.records.allowed(tx, actor, event, context);
  }

  async destination(tx: Tx, recipientId: string, event: EventRef, record: RecordContext) {
    if (event.module !== 'leave') return record.path;
    const actor = await this.actor(tx, recipientId);
    return actor ? this.records.destination(tx, actor, event, record) : '';
  }

  async actor(tx: Tx, id: string): Promise<Actor | null> {
    const row = await tx.user.findFirst({ where: { id, ...activeUser }, select: { userType: { select: { code: true } } } });
    return row?.userType ? { sub: id, userType: row.userType.code } : null;
  }

  private async ids(tx: Tx, event: EventRef, context: RecordContext, rule: RecipientRule): Promise<Recipient[]> {
    switch (rule.strategy) {
      case 'SPECIFIC': return rule.id ? [userRecipient(rule.id)] : [];
      case 'OWNER': return context.ownerId ? [userRecipient(context.ownerId)] : [];
      case 'REQUESTER': return context.requesterId ? [userRecipient(context.requesterId)] : [];
      case 'ASSIGNED': return (context.assignees ?? []).map(userRecipient);
      case 'TRAINER': return (context.trainerIds ?? []).map(userRecipient);
      case 'MENTOR': return (context.mentorIds ?? []).map(userRecipient);
      case 'CUSTOMER': return context.contactId ? [{ id: context.contactId, kind: 'CONTACT' }] : [];
      case 'PARTICIPANT': return (context.participantIds ?? []).map(id => ({ id, kind: 'PARTICIPANT' }));
      case 'MANAGER': {
        const employeeIds = uniqueIds([context.ownerId, context.requesterId, ...(context.assignees ?? [])]);
        const employees = await tx.employeeProfile.findMany({ where: { userId: { in: employeeIds } }, select: { reportingToId: true } });
        return uniqueIds(employees.map(employee => employee.reportingToId)).map(userRecipient);
      }
      case 'DEPARTMENT': {
        const departmentIds = context.departmentId ? [context.departmentId] : context.ownerId ?
          (await tx.userDepartment.findMany({ where: { userId: context.ownerId }, select: { departmentId: true } })).map(row=>row.departmentId) : [];
        return (await tx.userDepartment.findMany({ where: { departmentId: { in: departmentIds },
          department: { status: 'ACTIVE', deletedAt: null }, user: activeUser },
          select: { userId: true } })).map(row => userRecipient(row.userId));
      }
      case 'ROLE': return rule.id ? (await tx.userRole.findMany({ where: { roleId: rule.id,
        role: { status: 'ACTIVE', deletedAt: null }, user: activeUser }, select: { userId: true } })).map(row => userRecipient(row.userId)) : [];
      case 'APPROVER': return this.approvers(tx, event, context);
    }
  }

  private async approvers(tx: Tx, event: EventRef, context: RecordContext) {
    if (event.module === 'quotations') {
      if (!event.sourceId) return [];
      const submission = await tx.quotationApproval.findFirst({ where: { revisionId: event.sourceId, action: 'SUBMITTED',
        revision: { quotationId: context.id, current: true, status: 'PENDING_APPROVAL' } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: { rule: true, revision: { select: { preparedById: true, quotation: true } } } });
      if (!submission?.rule.active) return [];
      const { revision, rule, actorId } = submission;
      return (await this.quoteApproval.eligible(tx, revision.quotation, rule,
        [revision.quotation.createdById, revision.preparedById, actorId])).map(userRecipient);
    }
    const code = event.module === 'billing' ? 'billing.approve' :
      event.module === 'payments' ? ((await tx.paymentRecord.findUnique({ where: { id: context.id }, select: { status: true } }))?.status ===
        'PENDING_VERIFICATION' ? 'payments.verify' : 'payments.approve') : event.module === 'leave' ? 'leave.approve' : null;
    if (!code) return [];
    const users = await tx.user.findMany({ where: { ...activeUser, id: { not: context.ownerId ?? '' },
      emailVerifiedAt: { not: null }, OR: [
        { userType: { code: 'SUPER_ADMIN' } },
        { userPermissions: { some: { effect: 'ALLOW', permission: { code, status: 'ACTIVE' } } } },
        { userRoles: { some: { role: { status: 'ACTIVE', deletedAt: null, permissions: { some: { permission: { code, status: 'ACTIVE' } } } } } } },
      ] }, select: { id: true, userType: { select: { code: true } } } });
    const found: Recipient[] = [];
    for (const row of users) {
      if (!row.userType) continue;
      const actor = { sub: row.id, userType: row.userType.code };
      try {
        const eligible = event.module === 'billing' ? Boolean(await tx.billingInvoice.count({ where: { id: context.id, creatorId: { not: actor.sub },
            ...await this.billing.invoiceFilter(tx, actor, code) } })) :
          event.module === 'payments' ? Boolean(await tx.paymentRecord.count({ where: { id: context.id, creatorId: { not: actor.sub },
            ...await this.payments.paymentFilter(tx, actor, code) } })) : await this.records.leaveApprovalAllowed(tx, actor, context.id);
        if (eligible) found.push(userRecipient(row.id));
      } catch (error) {
        if (!(error instanceof ForbiddenException) && !(error instanceof NotFoundException)) throw error;
      }
    }
    return found;
  }
}
