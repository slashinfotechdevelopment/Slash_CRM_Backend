import { Injectable, BadRequestException, ConflictException } from '@nestjs/common';
import { AuditAction, BalanceFieldAffected, LeaveApprovalDecision, LeaveRequestStatus, LeaveTransactionType, RecordStatus } from '../../../generated/prisma/enums';
import { Prisma } from '../../../generated/prisma/client';
import { ApplyLeaveRequestDto } from '../dto/apply-leave-request.dto';
import { calculateAvailableBalance, formatDateOnly, generateLeaveRequestNumber, parseDateOnly } from '../utils/leave.util';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { LeaveWorkdayService } from './leave-workday.service';

@Injectable()
export class LeaveApplicationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly workdayService: LeaveWorkdayService,
  ) {}

  /**
   * Applies for a leave request with pessimistic row-locking and immutable ledger logging.
   */
  async applyLeaveRequest(dto: ApplyLeaveRequestDto, actorUserId: string) {
    const targetUserId = dto.forUserId ?? actorUserId;
    const startDate = parseDateOnly(dto.startDate);
    const endDate = parseDateOnly(dto.endDate);

    if (startDate.getTime() > endDate.getTime()) {
      throw new BadRequestException('startDate cannot be after endDate.');
    }

    const now = new Date();
    now.setUTCHours(0, 0, 0, 0);

    const year = startDate.getUTCFullYear();

    // Verify leave type
    const leaveType = await this.prisma.leaveType.findUnique({
      where: { id: dto.leaveTypeId },
      include: {
        policies: {
          where: {
            status: RecordStatus.ACTIVE,
            effectiveFrom: { lte: startDate },
            OR: [{ effectiveTo: null }, { effectiveTo: { gte: startDate } }],
          },
          orderBy: { version: 'desc' },
          take: 1,
        },
      },
    });

    if (!leaveType || leaveType.status !== RecordStatus.ACTIVE) {
      throw new BadRequestException('Invalid or inactive leave type selected.');
    }

    const activePolicy = leaveType.policies[0];
    if (!activePolicy) {
      throw new BadRequestException('No active policy version found for this leave type.');
    }

    // Minimum notice period check
    if (activePolicy.minNoticeDays > 0) {
      const diffMs = startDate.getTime() - now.getTime();
      const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
      if (diffDays < activePolicy.minNoticeDays) {
        throw new BadRequestException(
          `This leave policy requires at least ${activePolicy.minNoticeDays} days advance notice.`,
        );
      }
    }

    // Supporting document check
    if (activePolicy.requiresDocument && !dto.attachmentMediaId) {
      throw new BadRequestException(
        'Supporting document / medical certificate is required for this leave type.',
      );
    }

    // Half day validation
    const isHalfDay = Boolean(dto.isHalfDay);
    if (isHalfDay && !dto.halfDayPeriod) {
      throw new BadRequestException('halfDayPeriod (FIRST_HALF or SECOND_HALF) is required for half-day leave.');
    }

    // Anti-overlap check: Check for existing PENDING or APPROVED requests
    const overlapping = await this.prisma.leaveRequest.findFirst({
      where: {
        userId: targetUserId,
        status: { in: [LeaveRequestStatus.PENDING, LeaveRequestStatus.APPROVED] },
        startDate: { lte: endDate },
        endDate: { gte: startDate },
      },
    });

    if (overlapping) {
      throw new ConflictException(
        `Leave request already exists for dates overlapping ${formatDateOnly(startDate)} to ${formatDateOnly(endDate)} (Request #${overlapping.requestNumber}, Status: ${overlapping.status}).`,
      );
    }

    // Calculate requested working days
    const { totalDays } = await this.workdayService.calculateWorkingDays(
      targetUserId,
      activePolicy,
      startDate,
      endDate,
      isHalfDay,
    );

    if (totalDays <= 0) {
      throw new BadRequestException(
        'Selected leave date range contains 0 working days (all dates are holidays or weekly offs).',
      );
    }

    if (activePolicy.maxConsecutiveDays && totalDays > activePolicy.maxConsecutiveDays) {
      throw new BadRequestException(
        `Application exceeds maximum consecutive days permitted (${activePolicy.maxConsecutiveDays} days).`,
      );
    }

    // Monthly leave allowance cap validation (e.g. max 2 days per calendar month)
    if (activePolicy.maxDaysPerMonth) {
      const startOfMonth = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), 1));
      const endOfMonth = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth() + 1, 0, 23, 59, 59));

      const existingMonthRequests = await this.prisma.leaveRequest.findMany({
        where: {
          userId: targetUserId,
          leaveTypeId: leaveType.id,
          status: { in: [LeaveRequestStatus.PENDING, LeaveRequestStatus.APPROVED] },
          startDate: { gte: startOfMonth, lte: endOfMonth },
        },
      });

      const monthAlreadyTaken = existingMonthRequests.reduce((sum, r) => sum + Number(r.totalDays), 0);
      const maxMonthly = Number(activePolicy.maxDaysPerMonth);

      if (monthAlreadyTaken + totalDays > maxMonthly) {
        throw new BadRequestException(
          `Monthly leave limit exceeded for ${leaveType.name}. Policy allows a maximum of ${maxMonthly} days per calendar month. You already have ${monthAlreadyTaken} days pending or approved this month.`,
        );
      }
    }

    // Concurrency-Safe Transaction: Lock LeaveBalance row & persist ledger
    const createdRequest = await this.prisma.$transaction(async (tx) => {
      // 1. Lock or initialize LeaveBalance
      let balance = await tx.leaveBalance.findUnique({
        where: {
          unique_user_leave_year: {
            userId: targetUserId,
            leaveTypeId: leaveType.id,
            year,
          },
        },
      });

      if (!balance) {
        // If not exists, provision zero balance
        balance = await tx.leaveBalance.create({
          data: {
            userId: targetUserId,
            leaveTypeId: leaveType.id,
            year,
            allocatedDays: leaveType.isPaid ? activePolicy.annualAllocation : new Prisma.Decimal(0),
            carriedForward: new Prisma.Decimal(0),
            adjustedDays: new Prisma.Decimal(0),
            usedDays: new Prisma.Decimal(0),
            pendingDays: new Prisma.Decimal(0),
          },
        });
      }

      // Re-read with raw pessimistic lock if MySQL/MariaDB
      const lockedBalances = await tx.$queryRaw<any[]>`
        SELECT * FROM leave_balances
        WHERE user_id = ${targetUserId} AND leave_type_id = ${leaveType.id} AND year = ${year}
        FOR UPDATE
      `;
      const currentBalance = lockedBalances[0] ?? balance;

      const allocated = Number(currentBalance.allocated_days ?? currentBalance.allocatedDays);
      const carried = Number(currentBalance.carried_forward ?? currentBalance.carriedForward);
      const adjusted = Number(currentBalance.adjusted_days ?? currentBalance.adjustedDays);
      const used = Number(currentBalance.used_days ?? currentBalance.usedDays);
      const pending = Number(currentBalance.pending_days ?? currentBalance.pendingDays);

      const available = calculateAvailableBalance(allocated, carried, adjusted, used, pending);

      // 2. Validate quota for paid leaves
      if (leaveType.isPaid && available < totalDays) {
        throw new BadRequestException(
          `Insufficient leave balance. Available: ${available} days, Requested: ${totalDays} days.`,
        );
      }

      // 3. Increment pending hold on balance
      const newPending = pending + totalDays;
      const newAvailable = calculateAvailableBalance(allocated, carried, adjusted, used, newPending);

      await tx.leaveBalance.update({
        where: { id: currentBalance.id },
        data: {
          pendingDays: new Prisma.Decimal(newPending),
          version: { increment: 1 },
        },
      });

      // 4. Create LeaveRequest
      const requestNumber = generateLeaveRequestNumber();
      const leaveRequest = await tx.leaveRequest.create({
        data: {
          requestNumber,
          userId: targetUserId,
          leaveTypeId: leaveType.id,
          leavePolicyVersionId: activePolicy.id,
          startDate,
          endDate,
          isHalfDay,
          halfDayPeriod: isHalfDay ? dto.halfDayPeriod : null,
          totalDays: new Prisma.Decimal(totalDays),
          reason: dto.reason.trim(),
          attachmentMediaId: dto.attachmentMediaId ?? null,
          status: LeaveRequestStatus.PENDING,
          policySnapshot: JSON.parse(JSON.stringify(activePolicy)),
        },
      });

      // 5. Append immutable 6-bucket transaction ledger
      await tx.leaveTransaction.create({
        data: {
          userId: targetUserId,
          leaveTypeId: leaveType.id,
          leaveRequestId: leaveRequest.id,
          transactionType: LeaveTransactionType.PENDING_HOLD,
          balanceFieldAffected: BalanceFieldAffected.PENDING_HOLD,
          amount: new Prisma.Decimal(totalDays),
          previousAllocated: new Prisma.Decimal(allocated),
          newAllocated: new Prisma.Decimal(allocated),
          previousCarriedForward: new Prisma.Decimal(carried),
          newCarriedForward: new Prisma.Decimal(carried),
          previousAdjusted: new Prisma.Decimal(adjusted),
          newAdjusted: new Prisma.Decimal(adjusted),
          previousUsed: new Prisma.Decimal(used),
          newUsed: new Prisma.Decimal(used),
          previousPending: new Prisma.Decimal(pending),
          newPending: new Prisma.Decimal(newPending),
          previousAvailable: new Prisma.Decimal(available),
          newAvailable: new Prisma.Decimal(newAvailable),
          reason: `Pending hold placed for request ${requestNumber}`,
          createdById: actorUserId,
        },
      });

      const employeeProfile = await tx.employeeProfile.findUnique({ where: { userId: targetUserId } });
      const internal = { status: RecordStatus.ACTIVE, deletedAt: null, authenticationRetiredAt: null,
        userType: { code: { in: ['SUPER_ADMIN', 'EMPLOYEE'] }, status: RecordStatus.ACTIVE } };
      const manager = employeeProfile?.reportingToId && employeeProfile.reportingToId !== targetUserId
        ? await tx.user.findFirst({ where: { ...internal, id: employeeProfile.reportingToId }, select: { id: true } }) : null;
      const approval = { code: 'leave.approve', status: RecordStatus.ACTIVE };
      const approver = manager ?? await tx.user.findFirst({
        where: { ...internal, id: { not: targetUserId },
          OR: [
            { userType: { code: 'SUPER_ADMIN', status: RecordStatus.ACTIVE } },
            { AND: [
              { userPermissions: { none: { permission: approval, effect: 'DENY' } } },
              { OR: [
                { userPermissions: { some: { permission: approval, effect: 'ALLOW', dataScope: 'ALL' } } },
                { AND: [
                  { userPermissions: { none: { permission: approval, effect: 'ALLOW', dataScope: { in: ['OWN', 'ASSIGNED', 'DEPARTMENT'] } } } },
                  { userRoles: { some: { role: { status: RecordStatus.ACTIVE, deletedAt: null,
                    permissions: { some: { permission: approval, dataScope: 'ALL' } } } } } },
                ] },
              ] },
            ] },
          ],
        }, orderBy: { id: 'asc' }, select: { id: true },
      });
      if (!approver) throw new BadRequestException('No eligible leave approver is available.');
      const approverUserId = approver.id;

      await tx.leaveApproval.create({
        data: {
          leaveRequestId: leaveRequest.id,
          approverUserId,
          level: 1,
          decision: LeaveApprovalDecision.PENDING,
        },
      });

      return leaveRequest;
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.CREATE,
      module: 'leave',
      entityType: 'LeaveRequest',
      entityId: createdRequest.id,
      newValues: createdRequest,
    });

    return createdRequest;
  }
}
