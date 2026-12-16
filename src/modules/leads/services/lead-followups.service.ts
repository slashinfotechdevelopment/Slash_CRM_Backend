import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { LeadReadsService } from './lead-reads.service';
import { CreateLeadFollowUpDto, UpdateLeadFollowUpDto } from '../dto/lead.dto';
import { FollowUpStatus, LeadActivityType, Prisma } from '../../../generated/prisma/client';

const statusHistory = {
  PENDING: { title: 'Follow-up Reopened', description: 'Follow-up reopened: ' },
  COMPLETED: { title: 'Follow-up Completed', description: 'Follow-up completed: ' },
  CANCELLED: { title: 'Follow-up Cancelled', description: 'Follow-up cancelled: ' },
} as const;

const employee = { id: true, userCode: true, name: true, email: true } as const;

@Injectable()
export class LeadFollowUpsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly leadReadsService: LeadReadsService,
  ) {}

  async createFollowUp(
    leadId: string,
    dto: CreateLeadFollowUpDto,
    actorUserId: string,
    actorUserType: string,
  ) {
    const scheduledAt = new Date(dto.scheduledAt);
    if (!Number.isFinite(scheduledAt.getTime())) {
      throw new BadRequestException('Invalid scheduledAt date format.');
    }
    return this.prisma.$transaction(async (tx) => {
      const scopeWhere = await this.leadReadsService.buildLeadVisibilityWhere(actorUserId, actorUserType, 'leads.update', tx);
      const lead = await tx.lead.findFirst({
        where: { AND: [{ id: leadId }, scopeWhere] },
        select: { assignedToId: true },
      });
      if (!lead) throw new NotFoundException('Lead not found.');

      const assignedToId = dto.assignedToId || lead.assignedToId || actorUserId;
      if (dto.assignedToId && !(await tx.user.findFirst({
        where: { id: assignedToId, status: 'ACTIVE', deletedAt: null, authenticationRetiredAt: null },
        select: { id: true },
      }))) {
        throw new BadRequestException('Select an active follow-up assignee.');
      }

      const followUp = await tx.leadFollowUp.create({
        data: {
          leadId,
          createdById: actorUserId,
          assignedToId,
          scheduledAt,
          note: dto.note || null,
          status: FollowUpStatus.PENDING,
        },
        include: { createdBy: { select: employee }, assignedTo: { select: employee } },
      });
      await tx.leadActivity.create({
        data: {
          leadId,
          actorId: actorUserId,
          type: LeadActivityType.NOTE,
          title: 'Follow-up Scheduled',
          description: 'Follow-up scheduled for ' + scheduledAt.toISOString() + ': ' + (dto.note || 'No note'),
          metadata: { followUpId: followUp.id, scheduledAt: scheduledAt.toISOString(), note: followUp.note },
        },
      });
      return followUp;
    });
  }

  async getFollowUps(
    leadId?: string,
    assignedToId?: string,
    status?: FollowUpStatus,
    actorUserId?: string,
    actorUserType?: string,
  ) {
    const lead = actorUserId && actorUserType
      ? await this.leadReadsService.buildLeadVisibilityWhere(actorUserId, actorUserType, 'leads.view')
      : undefined;
    return this.prisma.leadFollowUp.findMany({
      where: { leadId, assignedToId, status, lead },
      orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
      include: {
        lead: { select: { id: true, leadCode: true, leadName: true, phone: true, status: true, priority: true } },
        createdBy: { select: employee },
        assignedTo: { select: employee },
      },
    });
  }

  async updateFollowUp(
    followUpId: string,
    dto: UpdateLeadFollowUpDto,
    actorUserId: string,
    actorUserType: string,
  ) {
    const scheduledAt = dto.scheduledAt ? new Date(dto.scheduledAt) : undefined;
    if (scheduledAt && !Number.isFinite(scheduledAt.getTime())) {
      throw new BadRequestException('Invalid scheduledAt date format.');
    }

    return this.prisma.$transaction(async (tx) => {
      const scope = await this.leadReadsService.buildLeadVisibilityWhere(actorUserId, actorUserType, 'leads.update', tx);
      const where = { id: followUpId, lead: scope };
      const visible = await tx.leadFollowUp.findFirst({ where, select: { id: true } });
      if (!visible) throw new NotFoundException('Follow-up not found.');

      // Serialize competing updates before reading the state used to write history.
      await tx.$queryRaw(Prisma.sql`SELECT id FROM lead_follow_ups WHERE id = ${followUpId} FOR UPDATE`);
      const include = {
        lead: { select: { id: true, leadCode: true, leadName: true } },
        assignedTo: { select: employee },
      } as const;
      const previous = await tx.leadFollowUp.findFirst({ where, include });
      if (!previous) throw new NotFoundException('Follow-up not found.');

      const statusChanged = dto.status !== undefined && dto.status !== previous.status;
      const rescheduled = scheduledAt !== undefined && +scheduledAt !== +previous.scheduledAt;
      const noteChanged = dto.note !== undefined && dto.note !== previous.note;
      if (!statusChanged && !rescheduled && !noteChanged) return previous;

      const now = new Date();
      const updated = await tx.leadFollowUp.update({
        where,
        data: {
          scheduledAt,
          note: dto.note,
          status: dto.status,
          completedAt: statusChanged ? dto.status === FollowUpStatus.COMPLETED ? now : null : undefined,
        },
        include,
      });

      const note = updated.note || '';
      const context = {
        followUpId,
        scheduledAt: updated.scheduledAt.toISOString(),
        note: updated.note,
      };
      const events: Prisma.LeadActivityCreateManyInput[] = [];
      const entry = (title: string, description: string, metadata: Prisma.InputJsonValue) =>
        ({ leadId: updated.leadId, actorId: actorUserId, type: LeadActivityType.NOTE, title, description, metadata });

      if (statusChanged) {
        const { title, description } = statusHistory[updated.status];
        events.push(entry(title, description + note, {
          ...context, completedAt: updated.completedAt?.toISOString() ?? null,
        }));
      }
      if (rescheduled) {
        events.push(entry('Follow-up Rescheduled', 'Follow-up rescheduled: ' + note, {
          ...context, previousScheduledAt: previous.scheduledAt.toISOString(),
        }));
      } else if (noteChanged && !statusChanged) {
        events.push(entry('Follow-up Updated', 'Follow-up updated: ' + note, context));
      }
      await tx.leadActivity.createMany({ data: events });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }
}
