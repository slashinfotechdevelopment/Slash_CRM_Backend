import { Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../../../common/audit/audit.service';
import { AuditAction, LeadActivityType, RecordStatus } from '../../../generated/prisma/enums';
import type { AssignLeadDto } from '../dto/lead.dto';
import { PrismaService } from '../../../database/prisma.service';
import { LeadReadsService } from './lead-reads.service';

@Injectable()
export class LeadAssignmentService {
  constructor(private readonly prisma: PrismaService, private readonly auditService: AuditService,
    private readonly leadReadsService: LeadReadsService) {}

  /**
   * Assign lead to employee, department queue, or unassign (Phase 7.2)
   */
  async assignLead(
    leadId: string,
    dto: AssignLeadDto,
    actorUserId: string,
    actorUserType: string,
    actorIp?: string,
    actorUserAgent?: string,
  ) {
    const scopeWhere = await this.leadReadsService.buildLeadVisibilityWhere(actorUserId, actorUserType, 'leads.assign');
    const lead = await this.prisma.lead.findFirst({
      where: { AND: [{ id: leadId }, scopeWhere] },
      include: {
        assignedTo: { select: { id: true, name: true, userCode: true } },
        department: { select: { id: true, name: true, code: true } },
      },
    });

    if (!lead || lead.deletedAt) {
      throw new NotFoundException(`Lead with ID ${leadId} not found.`);
    }

    let targetAssigneeName = 'Unassigned';
    let newAssignedToId: string | null = null;
    let newAssignedById: string | null = null;
    let newAssignedAt: Date | null = null;
    let newDepartmentId: string | null = lead.departmentId;

    if (dto.unassign) {
      newAssignedToId = null;
      newAssignedById = null;
      newAssignedAt = null;
    } else if (dto.assignedToId) {
      const user = await this.prisma.user.findFirst({
        where: { id: dto.assignedToId, status: RecordStatus.ACTIVE, deletedAt: null },
        select: { id: true, name: true, userCode: true },
      });
      if (!user) {
        throw new NotFoundException(`Active assignee user with ID ${dto.assignedToId} not found.`);
      }
      newAssignedToId = user.id;
      newAssignedById = actorUserId;
      newAssignedAt = new Date();
      targetAssigneeName = `${user.name} (${user.userCode})`;
    }

    if (dto.departmentId !== undefined) {
      if (dto.departmentId) {
        const dept = await this.prisma.department.findFirst({
          where: { id: dto.departmentId, status: RecordStatus.ACTIVE },
        });
        if (!dept) {
          throw new NotFoundException(`Active department with ID ${dto.departmentId} not found.`);
        }
        newDepartmentId = dept.id;
      } else {
        newDepartmentId = null;
      }
    }

    const updated = await this.prisma.lead.update({
      where: { id: leadId },
      data: {
        assignedToId: newAssignedToId,
        assignedById: newAssignedById,
        assignedAt: newAssignedAt,
        departmentId: newDepartmentId,
      },
      include: {
        assignedTo: { select: { id: true, userCode: true, name: true, email: true } },
        department: { select: { id: true, code: true, name: true } },
      },
    });

    // Activity log entry
    await this.prisma.leadActivity.create({
      data: {
        leadId,
        actorId: actorUserId,
        type: LeadActivityType.ASSIGNMENT,
        title: 'Lead Assignment Updated',
        description: `Lead assigned to: ${targetAssigneeName}. Note: ${dto.note || 'None'}.`,
        metadata: {
          previousAssigneeId: lead.assignedToId,
          newAssigneeId: newAssignedToId,
          departmentId: newDepartmentId,
        },
      },
    });

    // Audit log
    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.UPDATE,
      module: 'leads',
      entityType: 'LEAD',
      entityId: leadId,
      oldValues: { assignedToId: lead.assignedToId, departmentId: lead.departmentId },
      newValues: { assignedToId: newAssignedToId, departmentId: newDepartmentId },
      ipAddress: actorIp,
      userAgent: actorUserAgent,
    });

    return updated;
  }
}
