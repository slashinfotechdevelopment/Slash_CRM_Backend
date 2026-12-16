import { Injectable } from '@nestjs/common';
import { AuditAction, BalanceFieldAffected, LeaveTransactionType } from '../../../generated/prisma/enums';
import { Prisma } from '../../../generated/prisma/client';
import { AdjustLeaveBalanceDto } from '../dto/adjust-leave-balance.dto';
import { calculateAvailableBalance } from '../utils/leave.util';
import { QueryLeaveTransactionsDto } from '../dto/query-leave.dto';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';

@Injectable()
export class LeaveBalanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Manual balance adjustment by HR / Super Admin with full 6-bucket audit ledger.
   */
  async adjustLeaveBalance(dto: AdjustLeaveBalanceDto, actorUserId: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      let balance = await tx.leaveBalance.findUnique({
        where: {
          unique_user_leave_year: {
            userId: dto.userId,
            leaveTypeId: dto.leaveTypeId,
            year: dto.year,
          },
        },
      });

      if (!balance) {
        balance = await tx.leaveBalance.create({
          data: {
            userId: dto.userId,
            leaveTypeId: dto.leaveTypeId,
            year: dto.year,
            allocatedDays: new Prisma.Decimal(0),
            carriedForward: new Prisma.Decimal(0),
            adjustedDays: new Prisma.Decimal(0),
            usedDays: new Prisma.Decimal(0),
            pendingDays: new Prisma.Decimal(0),
          },
        });
      }

      // Lock row
      const lockedBalances = await tx.$queryRaw<any[]>`
        SELECT * FROM leave_balances
        WHERE user_id = ${dto.userId} AND leave_type_id = ${dto.leaveTypeId} AND year = ${dto.year}
        FOR UPDATE
      `;
      const current = lockedBalances[0] ?? balance;

      const allocated = Number(current.allocated_days ?? current.allocatedDays);
      const carried = Number(current.carried_forward ?? current.carriedForward);
      const adjusted = Number(current.adjusted_days ?? current.adjustedDays);
      const used = Number(current.used_days ?? current.usedDays);
      const pending = Number(current.pending_days ?? current.pendingDays);

      const delta = dto.adjustedDays;
      const newAdjusted = adjusted + delta;
      const newAvailable = calculateAvailableBalance(allocated, carried, newAdjusted, used, pending);
      const prevAvailable = calculateAvailableBalance(allocated, carried, adjusted, used, pending);

      const updated = await tx.leaveBalance.update({
        where: { id: current.id },
        data: {
          adjustedDays: new Prisma.Decimal(newAdjusted),
          version: { increment: 1 },
        },
      });

      await tx.leaveTransaction.create({
        data: {
          userId: dto.userId,
          leaveTypeId: dto.leaveTypeId,
          transactionType:
            delta >= 0
              ? LeaveTransactionType.MANUAL_ADJUSTMENT_CREDIT
              : LeaveTransactionType.MANUAL_ADJUSTMENT_DEBIT,
          balanceFieldAffected: BalanceFieldAffected.ADJUSTED,
          amount: new Prisma.Decimal(delta),
          previousAllocated: new Prisma.Decimal(allocated),
          newAllocated: new Prisma.Decimal(allocated),
          previousCarriedForward: new Prisma.Decimal(carried),
          newCarriedForward: new Prisma.Decimal(carried),
          previousAdjusted: new Prisma.Decimal(adjusted),
          newAdjusted: new Prisma.Decimal(newAdjusted),
          previousUsed: new Prisma.Decimal(used),
          newUsed: new Prisma.Decimal(used),
          previousPending: new Prisma.Decimal(pending),
          newPending: new Prisma.Decimal(pending),
          previousAvailable: new Prisma.Decimal(prevAvailable),
          newAvailable: new Prisma.Decimal(newAvailable),
          reason: dto.reason.trim(),
          createdById: actorUserId,
        },
      });

      return updated;
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.UPDATE,
      module: 'leave',
      entityType: 'LeaveBalance',
      entityId: result.id,
      newValues: result,
    });

    return result;
  }

  /**
   * Retrieves balances for an employee in a given fiscal year.
   */
  async getEmployeeBalances(userId: string, year = new Date().getFullYear()) {
    const balances = await this.prisma.leaveBalance.findMany({
      where: { userId, year },
      include: { leaveType: true },
      orderBy: { leaveType: { name: 'asc' } },
    });

    return balances.map((b) => {
      const allocated = Number(b.allocatedDays);
      const carried = Number(b.carriedForward);
      const adjusted = Number(b.adjustedDays);
      const used = Number(b.usedDays);
      const pending = Number(b.pendingDays);
      const available = calculateAvailableBalance(allocated, carried, adjusted, used, pending);

      return {
        ...b,
        availableDays: available,
      };
    });
  }

  /**
   * Retrieves leave transaction audit ledger history.
   */
  async getTransactions(query: QueryLeaveTransactionsDto) {
    const { userId, leaveTypeId, leaveRequestId, page = 1, limit = 50 } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.LeaveTransactionWhereInput = {};
    if (userId) where.userId = userId;
    if (leaveTypeId) where.leaveTypeId = leaveTypeId;
    if (leaveRequestId) where.leaveRequestId = leaveRequestId;

    const [items, total] = await Promise.all([
      this.prisma.leaveTransaction.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, name: true, email: true, userCode: true } },
          createdBy: { select: { id: true, name: true, userCode: true } },
          leaveType: true,
        },
      }),
      this.prisma.leaveTransaction.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }
}
