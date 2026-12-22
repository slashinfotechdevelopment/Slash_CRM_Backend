import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { LeadReadsService } from './lead-reads.service';
import { CreateLeadActivityDto } from '../dto/lead.dto';
import { LeadActivityType } from '../../../generated/prisma/client';

@Injectable()
export class LeadActivitiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly leadReadsService: LeadReadsService,
  ) {}

  /**
   * Log an activity (Call, Note, Meeting, Email, Status change, etc.)
   */
  async createActivity(
    leadId: string,
    dto: CreateLeadActivityDto,
    actorUserId: string,
    actorUserType: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const scopeWhere = await this.leadReadsService.buildLeadVisibilityWhere(actorUserId, actorUserType, 'leads.update', tx);
      const now = new Date();
      const updated = await tx.lead.updateMany({
        where: { AND: [{ id: leadId }, scopeWhere] },
        data: {
          lastActivityAt: now,
          ...(dto.type === LeadActivityType.CALL && { lastContactedAt: now }),
        },
      });
      if (!updated.count) {
        throw new NotFoundException(`Lead with ID ${leadId} not found.`);
      }
      return tx.leadActivity.create({
        data: {
          leadId,
          actorId: actorUserId,
          type: dto.type,
          title: dto.title,
          description: dto.description || null,
          metadata: dto.metadata ?? undefined,
        },
        include: {
          actor: { select: { id: true, userCode: true, name: true, email: true } },
        },
      });
    });
  }

  /**
   * Get chronological activity timeline for a lead
   */
  async getLeadTimeline(leadId: string, actorUserId: string, actorUserType: string, archived = false) {
    const scopeWhere = await this.leadReadsService.buildLeadReadWhere(actorUserId, actorUserType, archived);
    const lead = await this.prisma.lead.findFirst({
      where: { AND: [{ id: leadId }, scopeWhere] },
      select: { id: true, leadCode: true, leadName: true },
    });

    if (!lead) {
      throw new NotFoundException(`Lead with ID ${leadId} not found.`);
    }

    const activities = await this.prisma.leadActivity.findMany({
      where: { leadId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        actor: { select: { id: true, userCode: true, name: true, email: true } },
      },
    });

    return {
      lead,
      total: activities.length,
      activities,
    };
  }
}

