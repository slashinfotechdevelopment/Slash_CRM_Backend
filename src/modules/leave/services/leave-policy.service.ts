import { Injectable, BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { AuditAction, LeaveAccrualFrequency, LeaveCategory, RecordStatus, WorkCalendarScope } from '../../../generated/prisma/enums';
import { Prisma } from '../../../generated/prisma/client';
import { CreateLeaveTypeDto } from '../dto/create-leave-type.dto';
import { UpdateLeaveTypeDto } from '../dto/update-leave-type.dto';
import { CreatePolicyVersionDto } from '../dto/create-policy-version.dto';
import { computeScopeKey, parseDateOnly } from '../utils/leave.util';
import { CreateWeeklyOffPolicyDto } from '../dto/create-weekly-off-policy.dto';
import { QueryWeeklyOffPoliciesDto } from '../dto/query-leave.dto';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';

@Injectable()
export class LeavePolicyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Creates a new LeaveType with its initial policy version (Version 1).
   */
  async createLeaveType(dto: CreateLeaveTypeDto, actorUserId: string) {
    const existing = await this.prisma.leaveType.findUnique({
      where: { code: dto.code.trim().toUpperCase() },
    });
    if (existing) {
      throw new ConflictException(`Leave type with code '${dto.code}' already exists.`);
    }

    const code = dto.code.trim().toUpperCase();
    const effectiveFrom = new Date();
    effectiveFrom.setUTCHours(0, 0, 0, 0);

    const result = await this.prisma.$transaction(async (tx) => {
      const leaveType = await tx.leaveType.create({
        data: {
          code,
          name: dto.name.trim(),
          description: dto.description?.trim() || null,
          category: dto.category ?? LeaveCategory.PAID,
          isPaid: dto.isPaid !== undefined ? dto.isPaid : true,
          status: RecordStatus.ACTIVE,
        },
      });

      const policyVersion = await tx.leavePolicyVersion.create({
        data: {
          leaveTypeId: leaveType.id,
          version: 1,
          effectiveFrom,
          effectiveTo: null,
          accrualFrequency: dto.accrualFrequency ?? LeaveAccrualFrequency.ANNUAL,
          annualAllocation: new Prisma.Decimal(dto.annualAllocation ?? 12.0),
          monthlyAllocation: dto.monthlyAllocation ? new Prisma.Decimal(dto.monthlyAllocation) : null,
          maxDaysPerMonth: dto.maxDaysPerMonth ? new Prisma.Decimal(dto.maxDaysPerMonth) : null,
          carryForwardExpiryMonths: dto.carryForwardExpiryMonths ?? null,
          maxConsecutiveDays: dto.maxConsecutiveDays ?? null,
          allowHalfDay: dto.allowHalfDay ?? true,
          requiresDocument: dto.requiresDocument ?? false,
          minNoticeDays: dto.minNoticeDays ?? 0,
          carryForwardLimit: new Prisma.Decimal(dto.carryForwardLimit ?? 0.0),
          excludeWeeklyOffs: dto.excludeWeeklyOffs ?? true,
          excludeHolidays: dto.excludeHolidays ?? true,
          applicableEmploymentType: dto.applicableEmploymentType ?? null,
          departmentId: dto.departmentId ?? null,
          status: RecordStatus.ACTIVE,
        },
      });

      return { leaveType, policyVersion };
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.CREATE,
      module: 'leave',
      entityType: 'LeaveType',
      entityId: result.leaveType.id,
      newValues: result,
    });

    return result;
  }

  /**
   * Retrieves all leave types with their current active policy version.
   */
  async getLeaveTypes(includeInactive = false) {
    const where: Prisma.LeaveTypeWhereInput = {};
    if (!includeInactive) {
      where.status = RecordStatus.ACTIVE;
    }

    const types = await this.prisma.leaveType.findMany({
      where,
      include: {
        policies: {
          where: { status: RecordStatus.ACTIVE },
          orderBy: { version: 'desc' },
          take: 1,
        },
      },
      orderBy: { name: 'asc' },
    });

    return types.map((t) => ({
      ...t,
      currentPolicy: t.policies[0] ?? null,
    }));
  }

  /**
   * Retrieves a single leave type by ID with all historical policy versions.
   */
  async getLeaveTypeById(id: string) {
    const leaveType = await this.prisma.leaveType.findUnique({
      where: { id },
      include: {
        policies: {
          orderBy: { version: 'desc' },
          include: { department: true },
        },
      },
    });

    if (!leaveType) {
      throw new NotFoundException('The requested leave type could not be found or has been deactivated.');
    }

    return leaveType;
  }

  /**
   * Updates leave type metadata.
   */
  async updateLeaveType(id: string, dto: UpdateLeaveTypeDto, actorUserId: string) {
    const existing = await this.prisma.leaveType.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('The requested leave type could not be found or has been deactivated.');
    }

    const updated = await this.prisma.leaveType.update({
      where: { id },
      data: {
        name: dto.name ? dto.name.trim() : undefined,
        description: dto.description !== undefined ? dto.description.trim() : undefined,
        category: dto.category,
        isPaid: dto.isPaid,
        status: dto.status,
      },
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.UPDATE,
      module: 'leave',
      entityType: 'LeaveType',
      entityId: id,
      oldValues: existing,
      newValues: updated,
    });

    return updated;
  }

  /**
   * Adds a new immutable policy version for a leave type, preserving previous versions.
   */
  async createPolicyVersion(leaveTypeId: string, dto: CreatePolicyVersionDto, actorUserId: string) {
    const leaveType = await this.prisma.leaveType.findUnique({
      where: { id: leaveTypeId },
      include: {
        policies: { orderBy: { version: 'desc' }, take: 1 },
      },
    });

    if (!leaveType) {
      throw new NotFoundException('The selected leave type could not be found.');
    }

    const nextVersion = (leaveType.policies[0]?.version ?? 0) + 1;
    const effectiveFrom = parseDateOnly(dto.effectiveFrom);
    const effectiveTo = dto.effectiveTo ? parseDateOnly(dto.effectiveTo) : null;

    if (effectiveTo && effectiveFrom.getTime() >= effectiveTo.getTime()) {
      throw new BadRequestException('effectiveFrom must be strictly before effectiveTo.');
    }

    const newPolicy = await this.prisma.$transaction(async (tx) => {
      // If previous policy had open effectiveTo, close it to previous day
      if (leaveType.policies[0] && !leaveType.policies[0].effectiveTo) {
        const prevEnd = new Date(effectiveFrom.getTime() - 24 * 60 * 60 * 1000);
        await tx.leavePolicyVersion.update({
          where: { id: leaveType.policies[0].id },
          data: { effectiveTo: prevEnd },
        });
      }

      return tx.leavePolicyVersion.create({
        data: {
          leaveTypeId,
          version: nextVersion,
          effectiveFrom,
          effectiveTo,
          accrualFrequency: dto.accrualFrequency ?? LeaveAccrualFrequency.ANNUAL,
          annualAllocation: new Prisma.Decimal(dto.annualAllocation),
          monthlyAllocation: dto.monthlyAllocation ? new Prisma.Decimal(dto.monthlyAllocation) : null,
          maxDaysPerMonth: dto.maxDaysPerMonth ? new Prisma.Decimal(dto.maxDaysPerMonth) : null,
          carryForwardExpiryMonths: dto.carryForwardExpiryMonths ?? null,
          maxConsecutiveDays: dto.maxConsecutiveDays ?? null,
          allowHalfDay: dto.allowHalfDay ?? true,
          requiresDocument: dto.requiresDocument ?? false,
          minNoticeDays: dto.minNoticeDays ?? 0,
          carryForwardLimit: new Prisma.Decimal(dto.carryForwardLimit ?? 0.0),
          excludeWeeklyOffs: dto.excludeWeeklyOffs ?? true,
          excludeHolidays: dto.excludeHolidays ?? true,
          applicableEmploymentType: dto.applicableEmploymentType ?? null,
          departmentId: dto.departmentId ?? null,
          status: RecordStatus.ACTIVE,
        },
      });
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.CREATE,
      module: 'leave',
      entityType: 'LeavePolicyVersion',
      entityId: newPolicy.id,
      newValues: newPolicy,
    });

    return newPolicy;
  }

  /**
   * Creates a weekly-off policy with deterministic scopeKey.
   */
  async createWeeklyOffPolicy(dto: CreateWeeklyOffPolicyDto, actorUserId: string) {
    const effectiveFrom = parseDateOnly(dto.effectiveFrom);
    const effectiveTo = dto.effectiveTo ? parseDateOnly(dto.effectiveTo) : null;
    const scopeType = dto.scopeType ?? WorkCalendarScope.GLOBAL;
    const { scopeKey, scopeValue } = computeScopeKey(
      scopeType,
      dto.departmentId,
      dto.location,
      dto.userId,
    );

    const existing = await this.prisma.weeklyOffPolicy.findUnique({
      where: {
        unique_weekly_off_scope_effective: {
          scopeKey,
          effectiveFrom,
        },
      },
    });

    if (existing) {
      throw new ConflictException(
        `Weekly-off policy already exists for scope '${scopeKey}' effective from ${dto.effectiveFrom}.`,
      );
    }

    const policy = await this.prisma.weeklyOffPolicy.create({
      data: {
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        daysOfWeek: dto.daysOfWeek,
        pattern: dto.pattern ?? 'ALL',
        effectiveFrom,
        effectiveTo,
        scopeType,
        scopeValue,
        scopeKey,
        departmentId: dto.departmentId ?? null,
        location: dto.location?.trim() || null,
        userId: dto.userId ?? null,
        status: RecordStatus.ACTIVE,
      },
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.CREATE,
      module: 'leave',
      entityType: 'WeeklyOffPolicy',
      entityId: policy.id,
      newValues: policy,
    });

    return policy;
  }

  /**
   * Retrieves active weekly-off policies.
   */
  async getWeeklyOffPolicies(query: QueryWeeklyOffPoliciesDto) {
    const where: Prisma.WeeklyOffPolicyWhereInput = {};
    if (query.status) {
      where.status = query.status;
    }
    if (query.scopeType) {
      where.scopeType = query.scopeType;
    }

    return this.prisma.weeklyOffPolicy.findMany({
      where,
      orderBy: { effectiveFrom: 'desc' },
      include: { department: true, user: { select: { id: true, name: true, userCode: true } } },
    });
  }
}
