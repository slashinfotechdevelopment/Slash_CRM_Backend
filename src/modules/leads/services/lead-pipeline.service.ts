import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { LeadStatus, LeadQualificationStatus, LeadActivityType, RecordStatus } from '../../../generated/prisma/enums';
import type { QualifyLeadDto, ChangeLeadStatusDto } from '../dto/lead.dto';
import { LeadReadsService } from './lead-reads.service';
import { LeadWritesService, validateLeadTransition } from './lead-writes.service';
import { leadTransaction, lockLead } from '../repositories/lead-enquiry.repository';

@Injectable()
export class LeadPipelineService {
  constructor(private readonly prisma: PrismaService, private readonly leadsService: LeadReadsService,
    private readonly writes: LeadWritesService) {}

  /**
   * Qualify or disqualify lead (Phase 7.4)
   */
  async qualifyLead(
    leadId: string,
    dto: QualifyLeadDto,
    actorUserId: string,
    actorUserType: string,
    actorIp?: string,
    actorUserAgent?: string,
  ) {
    return leadTransaction(this.prisma, async (tx) => {
      await lockLead(tx, leadId);
      const scopeWhere = await this.leadsService.buildLeadVisibilityWhere(actorUserId, actorUserType, 'leads.update', tx);
      const lead = await tx.lead.findFirst({ where: { AND: [{ id: leadId }, scopeWhere] } });
      if (!lead) throw new NotFoundException('Lead not found.');

      const next = dto.qualificationStatus === 'PENDING' ? undefined :
        dto.qualificationStatus === 'QUALIFIED' ? LeadStatus.QUALIFIED : LeadStatus.UNQUALIFIED;
      validateLeadTransition(lead.status, next);
      if (dto.qualificationStatus === LeadQualificationStatus.UNQUALIFIED && (!dto.unqualifiedReason || !dto.unqualifiedReason.trim())) {
        throw new BadRequestException('unqualifiedReason is required when qualificationStatus is UNQUALIFIED.');
      }

      const updated = await tx.lead.update({
        where: { id: leadId },
        data: {
          qualificationStatus: dto.qualificationStatus,
          ...(dto.qualificationStatus === LeadQualificationStatus.QUALIFIED && {
            status: LeadStatus.QUALIFIED,
          }),
          ...(dto.qualificationStatus === LeadQualificationStatus.UNQUALIFIED && {
            status: LeadStatus.UNQUALIFIED,
            unqualifiedReason: dto.unqualifiedReason || null,
          }),
        },
      });

      await tx.leadActivity.create({
        data: {
          leadId,
          actorId: actorUserId,
          type: LeadActivityType.QUALIFICATION,
          title: `Lead Marked as ${dto.qualificationStatus}`,
          description: `Qualification status changed to ${dto.qualificationStatus}. ${dto.unqualifiedReason ? `Reason: ${dto.unqualifiedReason}.` : ''} Note: ${dto.note || ''}`,
        },
      });

      await this.writes.audit(tx, { actor: { sub: actorUserId, userType: actorUserType }, ipAddress: actorIp, userAgent: actorUserAgent },
        'UPDATE', leadId, { qualificationStatus: lead.qualificationStatus, status: lead.status },
        { qualificationStatus: updated.qualificationStatus, status: updated.status },
      );

      return updated;
    });
  }

  /**
   * Change lead status & pipeline stage (Phase 7.4)
   */
  async changeStatus(
    leadId: string,
    dto: ChangeLeadStatusDto,
    actorUserId: string,
    actorUserType: string,
    actorIp?: string,
    actorUserAgent?: string,
  ) {
    return leadTransaction(this.prisma, async (tx) => {
      await lockLead(tx, leadId);
      const scopeWhere = await this.leadsService.buildLeadVisibilityWhere(actorUserId, actorUserType, 'leads.update', tx);
      const lead = await tx.lead.findFirst({ where: { AND: [{ id: leadId }, scopeWhere] } });
      if (!lead) throw new NotFoundException('Lead not found.');

      validateLeadTransition(lead.status, dto.status);

      if (dto.status === LeadStatus.LOST && (!dto.lostReason || !dto.lostReason.trim())) {
        throw new BadRequestException('lostReason is required when status is set to LOST.');
      }

      if (dto.status === LeadStatus.UNQUALIFIED && (!dto.unqualifiedReason || !dto.unqualifiedReason.trim())) {
        throw new BadRequestException('unqualifiedReason is required when status is set to UNQUALIFIED.');
      }

      if (dto.pipelineStageId) {
        const stage = await tx.pipelineStage.findFirst({
          where: { id: dto.pipelineStageId, status: RecordStatus.ACTIVE },
        });
        if (!stage) {
          throw new NotFoundException(`Pipeline stage with ID ${dto.pipelineStageId} not found or inactive.`);
        }
      }

      const updated = await tx.lead.update({
        where: { id: leadId },
        data: {
          status: dto.status,
          ...(dto.lostReason !== undefined && { lostReason: dto.lostReason }),
          ...(dto.unqualifiedReason !== undefined && { unqualifiedReason: dto.unqualifiedReason }),
          ...(dto.pipelineStageId && { pipelineStageId: dto.pipelineStageId }),
        },
      });

      await tx.leadActivity.create({
        data: {
          leadId,
          actorId: actorUserId,
          type: LeadActivityType.STATUS_CHANGE,
          title: `Status Changed: ${dto.status}`,
          description: `Status changed from ${lead.status} to ${dto.status}. Note: ${dto.note || 'None'}.`,
        },
      });

      await this.writes.audit(tx, { actor: { sub: actorUserId, userType: actorUserType }, ipAddress: actorIp, userAgent: actorUserAgent },
        'UPDATE', leadId, { status: lead.status, pipelineStageId: lead.pipelineStageId },
        { status: updated.status, pipelineStageId: updated.pipelineStageId },
      );

      return updated;
    });
  }

}
