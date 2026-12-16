import { Injectable, BadRequestException, ConflictException, NotFoundException, ForbiddenException } from '@nestjs/common';
import { AuditAction, BalanceFieldAffected, LeaveCancellationStatus, LeaveRequestStatus, LeaveTransactionType, AttendanceStatus } from '../../../generated/prisma/enums';
import { Prisma } from '../../../generated/prisma/client';
import { CreateCancellationRequestDto } from '../dto/create-cancellation-request.dto';
import { calculateAvailableBalance, getDatesInRange, parseDateOnly } from '../utils/leave.util';
import { ReviewCancellationRequestDto } from '../dto/review-cancellation-request.dto';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';

@Injectable()
export class LeaveCancellationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Cancels a pending request immediately (releasing holds) or initiates cancellation for an approved leave.
   */
  async cancelLeaveRequest(requestId: string, dto: CreateCancellationRequestDto, actorUserId: string) {
    const request = await this.prisma.leaveRequest.findUnique({
      where: { id: requestId },
      include: { leaveType: true },
    });

    if (!request) {
      throw new NotFoundException('The requested leave application could not be found.');
    }

    if (request.status === LeaveRequestStatus.CANCELLED) {
      throw new BadRequestException('Leave request is already cancelled.');
    }

    // PENDING LEAVE: Instant Self-Cancel by requester or admin
    if (request.status === LeaveRequestStatus.PENDING) {
      const result = await this.prisma.$transaction(async (tx) => {
        const year = request.startDate.getUTCFullYear();
        const totalDays = Number(request.totalDays);

        // Lock balance
        const lockedBalances = await tx.$queryRaw<any[]>`
          SELECT * FROM leave_balances
          WHERE user_id = ${request.userId} AND leave_type_id = ${request.leaveTypeId} AND year = ${year}
          FOR UPDATE
        `;
        const currentBalance = lockedBalances[0];

        if (currentBalance) {
          const allocated = Number(currentBalance.allocated_days);
          const carried = Number(currentBalance.carried_forward);
          const adjusted = Number(currentBalance.adjusted_days);
          const used = Number(currentBalance.used_days);
          const pending = Number(currentBalance.pending_days);

          const newPending = Math.max(0, pending - totalDays);
          const newAvailable = calculateAvailableBalance(allocated, carried, adjusted, used, newPending);
          const prevAvailable = calculateAvailableBalance(allocated, carried, adjusted, used, pending);

          await tx.leaveBalance.update({
            where: { id: currentBalance.id },
            data: {
              pendingDays: new Prisma.Decimal(newPending),
              version: { increment: 1 },
            },
          });

          await tx.leaveTransaction.create({
            data: {
              userId: request.userId,
              leaveTypeId: request.leaveTypeId,
              leaveRequestId: request.id,
              transactionType: LeaveTransactionType.HOLD_RELEASE_CANCELLED,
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
              previousAvailable: new Prisma.Decimal(prevAvailable),
              newAvailable: new Prisma.Decimal(newAvailable),
              reason: `Self-cancelled pending request ${request.requestNumber}`,
              createdById: actorUserId,
            },
          });
        }

        return tx.leaveRequest.update({
          where: { id: request.id },
          data: {
            status: LeaveRequestStatus.CANCELLED,
            cancelledByUserId: actorUserId,
            cancelledAt: new Date(),
          },
        });
      });

      await this.auditService.logAudit({
        actorUserId,
        action: AuditAction.UPDATE,
        module: 'leave',
        entityType: 'LeaveRequest',
        entityId: requestId,
        newValues: { status: LeaveRequestStatus.CANCELLED },
      });

      return { message: 'Pending leave request cancelled successfully.', request: result };
    }

    // APPROVED LEAVE: Submit Cancellation Request for manager review
    if (request.status === LeaveRequestStatus.APPROVED) {
      const existingReq = await this.prisma.leaveCancellationRequest.findFirst({
        where: {
          leaveRequestId: requestId,
          status: LeaveCancellationStatus.PENDING,
        },
      });

      if (existingReq) {
        throw new ConflictException('A cancellation request is already pending review for this leave.');
      }

      const cancellation = await this.prisma.leaveCancellationRequest.create({
        data: {
          leaveRequestId: requestId,
          requestedByUserId: actorUserId,
          reason: dto.reason.trim(),
          status: LeaveCancellationStatus.PENDING,
        },
      });

      await this.auditService.logAudit({
        actorUserId,
        action: AuditAction.CREATE,
        module: 'leave',
        entityType: 'LeaveCancellationRequest',
        entityId: cancellation.id,
        newValues: cancellation,
      });

      return {
        message: 'Leave cancellation request submitted for administrative review.',
        cancellation,
      };
    }

    throw new BadRequestException(`Cannot cancel leave request with status: ${request.status}`);
  }

  /**
   * Approves or rejects cancellation of an approved leave with balance restoration & attendance reversion.
   */
  async reviewCancellationRequest(cancellationId: string, dto: ReviewCancellationRequestDto, actorUserId: string) {
    const isApproved = dto.decision === LeaveCancellationStatus.APPROVED;

    const result = await this.prisma.$transaction(async (tx) => {
      const cancellation = await tx.leaveCancellationRequest.findUnique({
        where: { id: cancellationId },
        include: { leaveRequest: true },
      });

      if (!cancellation) {
        throw new NotFoundException('The requested cancellation request could not be found.');
      }

      if (cancellation.status !== LeaveCancellationStatus.PENDING) {
        throw new BadRequestException('Cancellation request has already been reviewed.');
      }

      // Anti-self-approval rule
      if (cancellation.leaveRequest.userId === actorUserId) {
        throw new ForbiddenException(
          'Anti-self-approval violation: You cannot review your own leave cancellation request.',
        );
      }

      const req = cancellation.leaveRequest;
      const totalDays = Number(req.totalDays);
      const year = req.startDate.getUTCFullYear();

      if (isApproved) {
        // 1. Lock LeaveBalance and restore quota
        const lockedBalances = await tx.$queryRaw<any[]>`
          SELECT * FROM leave_balances
          WHERE user_id = ${req.userId} AND leave_type_id = ${req.leaveTypeId} AND year = ${year}
          FOR UPDATE
        `;
        const currentBalance = lockedBalances[0];

        if (currentBalance) {
          const allocated = Number(currentBalance.allocated_days);
          const carried = Number(currentBalance.carried_forward);
          const adjusted = Number(currentBalance.adjusted_days);
          const used = Number(currentBalance.used_days);
          const pending = Number(currentBalance.pending_days);

          const newUsed = Math.max(0, used - totalDays);
          const newAvailable = calculateAvailableBalance(allocated, carried, adjusted, newUsed, pending);
          const prevAvailable = calculateAvailableBalance(allocated, carried, adjusted, used, pending);

          await tx.leaveBalance.update({
            where: { id: currentBalance.id },
            data: {
              usedDays: new Prisma.Decimal(newUsed),
              version: { increment: 1 },
            },
          });

          // 2. Append Transaction Ledger (CANCELLATION_REVERSAL)
          await tx.leaveTransaction.create({
            data: {
              userId: req.userId,
              leaveTypeId: req.leaveTypeId,
              leaveRequestId: req.id,
              transactionType: LeaveTransactionType.REVERSAL_CANCELLATION,
              balanceFieldAffected: BalanceFieldAffected.USED,
              amount: new Prisma.Decimal(-totalDays),
              previousAllocated: new Prisma.Decimal(allocated),
              newAllocated: new Prisma.Decimal(allocated),
              previousCarriedForward: new Prisma.Decimal(carried),
              newCarriedForward: new Prisma.Decimal(carried),
              previousAdjusted: new Prisma.Decimal(adjusted),
              newAdjusted: new Prisma.Decimal(adjusted),
              previousUsed: new Prisma.Decimal(used),
              newUsed: new Prisma.Decimal(newUsed),
              previousPending: new Prisma.Decimal(pending),
              newPending: new Prisma.Decimal(pending),
              previousAvailable: new Prisma.Decimal(prevAvailable),
              newAvailable: new Prisma.Decimal(newAvailable),
              reason: `Cancellation reversal approved: ${dto.reviewerNotes || 'Approved by reviewer'}`,
              createdById: actorUserId,
            },
          });
        }

        // 3. Mark LeaveRequest as CANCELLED
        await tx.leaveRequest.update({
          where: { id: req.id },
          data: {
            status: LeaveRequestStatus.CANCELLED,
            cancelledByUserId: actorUserId,
            cancelledAt: new Date(),
          },
        });

        // 4. ATTENDANCE RESTORATION (Revert ON_LEAVE)
        const leaveDates = getDatesInRange(new Date(req.startDate), new Date(req.endDate));
        for (const dateStr of leaveDates) {
          const attDate = parseDateOnly(dateStr);
          const rec = await tx.attendanceRecord.findUnique({
            where: {
              unique_user_daily_attendance: {
                userId: req.userId,
                attendanceDate: attDate,
              },
            },
            include: { sessions: true },
          });

          if (rec && rec.status === AttendanceStatus.ON_LEAVE) {
            // If sessions exist, return to PENDING_RECONCILIATION for recalculation; else PENDING_RECONCILIATION
            await tx.attendanceRecord.update({
              where: { id: rec.id },
              data: {
                status: AttendanceStatus.PENDING_RECONCILIATION,
                version: { increment: 1 },
              },
            });
          }
        }
      }

      // Update cancellation request record
      return tx.leaveCancellationRequest.update({
        where: { id: cancellationId },
        data: {
          status: dto.decision,
          reviewedByUserId: actorUserId,
          reviewedAt: new Date(),
          reviewerNotes: dto.reviewerNotes?.trim() || null,
        },
      });
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.STATUS_CHANGE,
      module: 'leave',
      entityType: 'LeaveCancellationRequest',
      entityId: cancellationId,
      newValues: result,
    });

    return result;
  }
}
