import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../../../common/audit/audit.service';
import { PrismaService } from '../../../database/prisma.service';
import { LeadActivityType, LeadPriority, LeadQualificationStatus, LeadSource, LeadStatus, RecordStatus, type Prisma } from '../../../generated/prisma/client';
import type { CatalogActor } from '../../catalog/services/catalog-access.service';
import type { CreateLeadDto, UpdateLeadDto } from '../dto/lead.dto';
import { LeadCatalogService, leadCatalogResponse, leadCatalogSummary } from './lead-catalog.service';
import { LeadCodeService } from './lead-code.service';
import { leadTransaction, lockLead } from '../repositories/lead-enquiry.repository';
import { normalizePhoneNumber } from '../utils/lead-phone.util';
import { LeadReadsService } from './lead-reads.service';

export interface LeadAuditContext {
  actor: CatalogActor;
  ipAddress?: string;
  userAgent?: string;
}

function alternatePhone(value: string | null | undefined) {
  if (!value) return null;
  try { return normalizePhoneNumber(value); }
  catch { return value.trim(); }
}

export function validateLeadTransition(before?: LeadStatus, after?: LeadStatus) {
  if (!after || before === after) return;
  if (before === 'CONVERTED') throw new BadRequestException('Converted leads cannot have their status reverted.');
  if (after === 'CONVERTED') throw new BadRequestException('Use the existing lead conversion action.');
}

@Injectable()
export class LeadWritesService {
  constructor(private readonly prisma: PrismaService, private readonly leadCodeService: LeadCodeService,
    private readonly auditService: AuditService, private readonly catalog: LeadCatalogService,
    private readonly reads: LeadReadsService) {}

  async create(dto: CreateLeadDto, ctx: LeadAuditContext) {
    const actorUserId = ctx.actor.sub;
    if (!dto.leadName?.trim()) throw new BadRequestException('leadName cannot be empty or only whitespace.');
    validateLeadTransition(undefined, dto.status);
    const normalizedPhone = normalizePhoneNumber(dto.phone);
    const normalizedAlternatePhone = alternatePhone(dto.alternatePhone);
    const leadDate = dto.leadDate ? new Date(dto.leadDate) : new Date();
    const expectedClosingDate = dto.expectedClosingDate ? new Date(dto.expectedClosingDate) : null;
    return leadTransaction(this.prisma, async (tx) => {
      const scope = await this.reads.resolveActorDataScope(actorUserId, ctx.actor.userType, 'leads.create', tx);
      if (scope === 'DEPARTMENT' && dto.departmentId) {
        const membership = await tx.userDepartment.findFirst({
          where: { userId: actorUserId, departmentId: dto.departmentId, department: { status: 'ACTIVE', deletedAt: null } },
        });
        if (!membership) throw new ForbiddenException('Destination department is outside your Lead scope.');
      }
      const classification = await this.catalog.resolve(tx, dto, ctx.actor);
      const leadCode = await this.leadCodeService.generateNextCode(tx);
      const defaultStage = dto.pipelineStageId ? null : await tx.pipelineStage.findFirst({
        where: { status: RecordStatus.ACTIVE }, orderBy: [{ order: 'asc' }], select: { id: true },
      });
      const resolvedPipelineStageId = dto.pipelineStageId || defaultStage?.id || null;
      const lead = await tx.lead.create({
        data: {
          ...classification,
          leadCode,
          leadDate,
          leadName: dto.leadName.trim(),
          phone: dto.phone.trim(),
          normalizedPhone,
          alternatePhone: normalizedAlternatePhone,
          email: dto.email ? dto.email.trim().toLowerCase() : null,
          companyName: dto.companyName ? dto.companyName.trim() : null,
          jobTitle: dto.jobTitle ? dto.jobTitle.trim() : null,
          website: dto.website ? dto.website.trim() : null,
          interestedCourse: dto.interestedCourse ? dto.interestedCourse.trim() : null,
          industry: dto.industry ? dto.industry.trim() : null,
          location: dto.location ? dto.location.trim() : null,
          address: dto.address ? dto.address.trim() : null,
          city: dto.city ? dto.city.trim() : null,
          state: dto.state ? dto.state.trim() : null,
          country: dto.country ? dto.country.trim() : null,
          pincode: dto.pincode ? dto.pincode.trim() : null,
          requirementDescription: dto.requirementDescription ? dto.requirementDescription.trim() : null,
          estimatedValue: dto.estimatedValue !== undefined ? dto.estimatedValue : null,
          currency: dto.currency || 'INR',
          expectedClosingDate,
          feedback1: dto.feedback1 || null,
          feedback2: dto.feedback2 || null,
          feedback3: dto.feedback3 || null,
          source: dto.source || LeadSource.MANUAL,
          sourceDetails: dto.sourceDetails || null,
          campaignName: dto.campaignName || null,
          createdById: actorUserId,
          departmentId: dto.departmentId || null,
          assignedToId: dto.assignedToId || null,
          assignedById: dto.assignedToId ? actorUserId : null,
          assignedAt: dto.assignedToId ? new Date() : null,
          priority: dto.priority || LeadPriority.MEDIUM,
          status: dto.status || LeadStatus.NEW,
          qualificationStatus: dto.qualificationStatus || LeadQualificationStatus.PENDING,
          pipelineStageId: resolvedPipelineStageId,
        },
        include: {
          ...leadCatalogSummary,
          createdBy: { select: { id: true, userCode: true, name: true, email: true } },
          assignedTo: { select: { id: true, userCode: true, name: true, email: true } },
          department: { select: { id: true, code: true, name: true } },
        },
      });

      // Create initial creation activity log
      await tx.leadActivity.create({
        data: {
          leadId: lead.id,
          actorId: actorUserId,
          type: LeadActivityType.NOTE,
          title: 'Lead Created',
          description: `Lead created manually with code ${lead.leadCode}.`,
        },
      });
      await this.audit(tx, ctx, 'CREATE', lead.id, undefined, lead);
      return leadCatalogResponse(lead);
    });
  }

  update(id: string, dto: UpdateLeadDto, ctx: LeadAuditContext) {
    return leadTransaction(this.prisma, async (tx) => {
      const existing = await this.scoped(tx, ctx, id, 'leads.update');
      validateLeadTransition(existing.status, dto.status);
      if (dto.leadName !== undefined && !dto.leadName?.trim()) throw new BadRequestException('Lead name is required.');
      const phoneToUpdate = dto.phone === undefined ? existing.phone : dto.phone?.trim() ?? '';
      const normalizedPhone = dto.phone === undefined ? existing.normalizedPhone : normalizePhoneNumber(phoneToUpdate);
      const alternatePhoneToUpdate = dto.alternatePhone === undefined ? existing.alternatePhone : alternatePhone(dto.alternatePhone);
      const classification = await this.catalog.resolve(tx, dto, ctx.actor, existing);
      if (existing.status === 'CONVERTED' &&
        (classification.serviceOfferingId !== existing.serviceOfferingId ||
          classification.serviceCategoryId !== existing.serviceCategoryId ||
          classification.offeringPlanId !== existing.offeringPlanId ||
          (dto.qualificationStatus !== undefined && dto.qualificationStatus !== existing.qualificationStatus)) &&
        await tx.deal.count({ where: { sourceLeadId: id } })) {
        throw new BadRequestException('A Lead linked to a Deal retains its conversion classification and qualification.');
      }
      const data: Prisma.LeadUncheckedUpdateInput = {
        ...(dto.leadDate && { leadDate: new Date(dto.leadDate) }),
        ...classification,
        ...(dto.leadName && { leadName: dto.leadName.trim() }),
        phone: phoneToUpdate,
        normalizedPhone,
        alternatePhone: alternatePhoneToUpdate,
        ...(dto.email !== undefined && { email: dto.email ? dto.email.trim().toLowerCase() : null }),
        ...(dto.companyName !== undefined && { companyName: dto.companyName ? dto.companyName.trim() : null }),
        ...(dto.jobTitle !== undefined && { jobTitle: dto.jobTitle ? dto.jobTitle.trim() : null }),
        ...(dto.website !== undefined && { website: dto.website ? dto.website.trim() : null }),
        ...(dto.interestedCourse !== undefined && { interestedCourse: dto.interestedCourse ? dto.interestedCourse.trim() : null }),
        ...(dto.industry !== undefined && { industry: dto.industry ? dto.industry.trim() : null }),
        ...(dto.location !== undefined && { location: dto.location ? dto.location.trim() : null }),
        ...(dto.address !== undefined && { address: dto.address ? dto.address.trim() : null }),
        ...(dto.city !== undefined && { city: dto.city ? dto.city.trim() : null }),
        ...(dto.state !== undefined && { state: dto.state ? dto.state.trim() : null }),
        ...(dto.country !== undefined && { country: dto.country ? dto.country.trim() : null }),
        ...(dto.pincode !== undefined && { pincode: dto.pincode ? dto.pincode.trim() : null }),
        ...(dto.requirementDescription !== undefined && { requirementDescription: dto.requirementDescription ? dto.requirementDescription.trim() : null }),
        ...(dto.estimatedValue !== undefined && { estimatedValue: dto.estimatedValue }),
        ...(dto.currency && { currency: dto.currency }),
        ...(dto.expectedClosingDate !== undefined && { expectedClosingDate: dto.expectedClosingDate ? new Date(dto.expectedClosingDate) : null }),
        ...(dto.feedback1 !== undefined && { feedback1: dto.feedback1 }),
        ...(dto.feedback2 !== undefined && { feedback2: dto.feedback2 }),
        ...(dto.feedback3 !== undefined && { feedback3: dto.feedback3 }),
        ...(dto.source && { source: dto.source }),
        ...(dto.sourceDetails !== undefined && { sourceDetails: dto.sourceDetails }),
        ...(dto.campaignName !== undefined && { campaignName: dto.campaignName }),
        ...(dto.priority && { priority: dto.priority }),
        ...(dto.status && { status: dto.status }),
        ...(dto.qualificationStatus && { qualificationStatus: dto.qualificationStatus }),
        pipelineStageId: dto.pipelineStageId,
        departmentId: dto.departmentId,
        assignedToId: dto.assignedToId,
        ...(dto.unqualifiedReason !== undefined && { unqualifiedReason: dto.unqualifiedReason }),
        ...(dto.lostReason !== undefined && { lostReason: dto.lostReason }),
      };

      const updated = await tx.lead.update({
        where: { id }, data,
        include: {
          ...leadCatalogSummary,
          createdBy: { select: { id: true, userCode: true, name: true, email: true } },
          assignedTo: { select: { id: true, userCode: true, name: true, email: true } },
          assignedBy: { select: { id: true, userCode: true, name: true, email: true } },
          department: { select: { id: true, code: true, name: true } },
          pipelineStage: { select: { id: true, code: true, name: true, color: true } },
        },
      });
      await this.audit(tx, ctx, 'UPDATE', id, existing, updated);
      return leadCatalogResponse(updated);
    });
  }

  remove(id: string, ctx: LeadAuditContext) {
    return leadTransaction(this.prisma, async (tx) => {
      const lead = await this.scoped(tx, ctx, id, 'leads.delete');
      const deleted = await tx.lead.update({ where: { id }, data: { deletedAt: new Date(), deletedById: ctx.actor.sub } });
      await this.audit(tx, ctx, 'DELETE', id, lead, deleted);
      return { success: true, message: `Lead ${lead.leadCode} deleted successfully.` };
    });
  }

  restore(id: string, ctx: LeadAuditContext) {
    return leadTransaction(this.prisma, async (tx) => {
      await lockLead(tx, id);
      const scope = await this.reads.buildLeadVisibilityWhere(ctx.actor.sub, ctx.actor.userType, 'leads.restore', tx);
      const lead = await tx.lead.findFirst({ where: { ...scope, id, deletedAt: undefined } });
      if (!lead) throw new NotFoundException('Lead not found.');
      if (!lead.deletedAt) throw new BadRequestException('Lead is not archived.');
      const restored = await tx.lead.update({ where: { id }, data: { deletedAt: null, deletedById: null } });
      await this.audit(tx, ctx, 'RESTORE', id, lead, restored);
      return restored;
    });
  }

  private async scoped(tx: Prisma.TransactionClient, ctx: LeadAuditContext, id: string, action: string) {
    await lockLead(tx, id);
    const { sub, userType } = ctx.actor;
    const view = await this.reads.buildLeadVisibilityWhere(sub, userType, 'leads.view', tx);
    const scope = await this.reads.buildLeadVisibilityWhere(sub, userType, action, tx);
    const row = await tx.lead.findFirst({ where: { id, AND: [view, scope] } });
    if (!row) throw new NotFoundException('Lead not found.');
    return row;
  }

  async audit(tx: Prisma.TransactionClient, ctx: LeadAuditContext, action: Prisma.AuditLogUncheckedCreateInput['action'],
    id: string, oldValues?: unknown, newValues?: unknown) {
    await tx.auditLog.create({ data: {
      action, entityId: id, entityType: 'LEAD', module: 'leads', actorUserId: ctx.actor.sub,
      oldValues: this.auditService.sanitizeData(oldValues), newValues: this.auditService.sanitizeData(newValues),
      ipAddress: ctx.ipAddress, userAgent: ctx.userAgent?.slice(0, 500),
    } });
  }
}
