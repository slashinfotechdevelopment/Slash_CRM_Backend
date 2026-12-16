import { Injectable } from '@nestjs/common';
import type { Tx } from '../../settings/services/settings-store.service';
import type { EventRef } from '../repositories/notification-events.repository';

export const uniqueIds = (values: (string | null | undefined)[]) =>
  [...new Set(values.filter((value): value is string => !!value))];

export type RecordContext = {
  id: string;
  path: string;
  ownerId?: string | null;
  departmentId?: string | null;
  assignees?: string[];
  requesterId?: string | null;
  trainerIds?: string[];
  mentorIds?: string[];
  clientId?: string | null;
  contactId?: string | null;
  participantIds?: string[];
  batchId?: string;
};

@Injectable()
export class NotificationRecordsService {
  async generic(tx: Tx, event: EventRef): Promise<RecordContext | null> {
    const id = event.recordId;
    switch (event.module) {
      case 'leads': {
        const row = await tx.lead.findFirst({ where: { id, deletedAt: null },
          select: { createdById: true, departmentId: true, assignedToId: true } });
        if (!row) return null;
        const followup = event.kind === 'leads.followup_due' && event.sourceId ? await tx.leadFollowUp.findFirst({
          where: { id: event.sourceId, leadId: id, status: 'PENDING' }, select: { assignedToId: true },
        }) : null;
        return { id, path: '/leads/' + id, ownerId: row.createdById, departmentId: row.departmentId,
          assignees: uniqueIds([followup?.assignedToId ?? row.assignedToId]) };
      }
      case 'deals': {
        const row = await tx.deal.findFirst({ where: { id, deletedAt: null },
          select: { createdById: true, departmentId: true, assignedToId: true, clientId: true } });
        return row && { id, path: '/deals/' + id, ownerId: row.createdById, departmentId: row.departmentId,
          assignees: uniqueIds([row.assignedToId]), clientId: row.clientId };
      }
      case 'clients': {
        const row = await tx.client.findFirst({ where: { id, deletedAt: null, status: 'ACTIVE' },
          select: { createdById: true, departmentId: true, assignments: {
            where: { status: 'ACTIVE', deletedAt: null, ...(event.sourceId ? { id: event.sourceId } : {}) },
            select: { employeeId: true },
          } } });
        return row && { id, path: '/clients/' + id, ownerId: row.createdById, departmentId: row.departmentId,
          assignees: row.assignments.map(item => item.employeeId), clientId: id };
      }
      case 'tasks': {
        const row = await tx.task.findFirst({ where: { id, deletedAt: null },
          select: { createdById: true, departmentId: true, assigneeId: true } });
        return row && { id, path: '/tasks/' + id, ownerId: row.createdById, departmentId: row.departmentId,
          assignees: uniqueIds([row.assigneeId]) };
      }
      case 'work_logs': {
        const row = await tx.workLog.findUnique({ where: { id }, select: { employeeId: true, departmentId: true } });
        return row && { id, path: '/execution/work-logs', ownerId: row.employeeId, requesterId: row.employeeId,
          departmentId: row.departmentId, assignees: [row.employeeId] };
      }
      case 'attendance': {
        const row = await tx.attendanceRecord.findUnique({ where: { id }, select: { userId: true } });
        return row && { id, path: '/attendance/my', ownerId: row.userId, requesterId: row.userId, assignees: [row.userId] };
      }
      case 'leave': {
        const row = await tx.leaveRequest.findUnique({ where: { id }, select: { userId: true } });
        return row && { id, path: '', ownerId: row.userId, requesterId: row.userId, assignees: [row.userId] };
      }
      case 'projects': {
        const row = await tx.project.findUnique({ where: { id }, select: { creator: { select: { id: true } },
          managerId: true, responsibleId: true, departmentId: true, clientId: true,
          members: { where: { endedAt: null, ...(event.kind === 'projects.assigned' && event.sourceId ? { id: event.sourceId } : {}) },
            select: { employeeId: true } } } });
        if (!row) return null;
        const milestone = event.kind === 'projects.milestone_due' && event.sourceId ? await tx.projectMilestone.findFirst({
          where: { id: event.sourceId, projectId: id }, select: { responsibleId: true },
        }) : null;
        return { id, path: '/execution/projects/' + id, ownerId: row.creator.id, departmentId: row.departmentId, clientId: row.clientId,
          assignees: uniqueIds([row.managerId, row.responsibleId, milestone?.responsibleId, ...row.members.map(member => member.employeeId)]) };
      }
      case 'training': return this.training(tx, event);
      case 'support': {
        const row = await tx.supportTicket.findUnique({ where: { id }, select: { createdById: true, requesterId: true, departmentId: true,
          assigneeId: true, clientId: true, contactId: true, type: true } });
        return row && { id, path: '/support/tickets/' + id, ownerId: row.createdById, requesterId: row.requesterId,
          departmentId: row.departmentId, assignees: uniqueIds([row.assigneeId]), clientId: row.clientId,
          contactId: row.type === 'CUSTOMER_SUPPORT' ? row.contactId : null };
      }
    }
    return null;
  }

  private async training(tx: Tx, event: EventRef): Promise<RecordContext | null> {
    const completing = event.kind === 'training.completed';
    const placement = completing ? await tx.trainingPlacement.findFirst({
      where: { enrollmentId: event.recordId }, orderBy: [{ startsOn: 'desc' }, { id: 'desc' }],
      select: { batchId: true, participantId: true },
    }) : null;
    const id = completing ? placement?.batchId : event.recordId;
    if (!id) return null;
    const batch = await tx.trainingBatch.findUnique({ where: { id }, select: {
      kind: true, departmentId: true, coordinatorId: true, createdById: true,
      trainers: { where: { activeSlot: 1 }, select: { employeeId: true } },
      placements: { where: { activeSlot: 1, ...(event.kind === 'training.enrolled' && event.sourceId ? { enrollmentId: event.sourceId } : {}) },
        take: 200, select: { participantId: true, enrollment: { select: { completedOn: true } } } },
    } });
    if (!batch) return null;
    const internship = batch.kind === 'INTERNSHIP';
    const staff = batch.trainers.map(row => row.employeeId);
    return { id: event.recordId, batchId: id, path: '/execution/' + (internship ? 'internships/' : 'courses/') + id,
      ownerId: batch.createdById, departmentId: batch.departmentId, assignees: uniqueIds([batch.coordinatorId, ...staff]),
      trainerIds: internship ? [] : staff, mentorIds: internship ? staff : [],
      participantIds: completing ? uniqueIds([placement?.participantId]) :
        uniqueIds(batch.placements.filter(row => row.enrollment.completedOn === null).map(row => row.participantId)) };
  }

  async finance(tx: Tx, event: EventRef): Promise<RecordContext | null> {
    const id = event.recordId;
    if (event.module === 'quotations') {
      const row = await tx.quotation.findUnique({ where: { id }, select: { createdById: true, departmentId: true, assignedToId: true, clientId: true } });
      return row && { id, path: '/quotations/' + id, ownerId: row.createdById, departmentId: row.departmentId,
        assignees: uniqueIds([row.assignedToId]), clientId: row.clientId };
    }
    const selection = { creatorId: true, clientId: true, client: { select: { departmentId: true } } } as const;
    const row = event.module === 'billing' ? await tx.billingInvoice.findUnique({ where: { id }, select: selection }) :
      event.module === 'agreements' ? await tx.billingAgreement.findUnique({ where: { id }, select: selection }) :
      event.module === 'payments' ? await tx.paymentRecord.findFirst({ where: { id, isSimulated: false }, select: selection }) : null;
    return row && { id, path: '/finance/' + ({ billing: 'documents/', agreements: 'agreements/', payments: 'payments/' }[event.module] ?? '') + id,
      ownerId: row.creatorId, clientId: row.clientId, departmentId: row.client.departmentId };
  }

  load(tx: Tx, event: EventRef) {
    return ['quotations', 'billing', 'agreements', 'payments'].includes(event.module) ? this.finance(tx, event) : this.generic(tx, event);
  }
}
