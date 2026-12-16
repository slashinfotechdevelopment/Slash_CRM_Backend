import { leaveReviewBlock } from '../utils/leave-review-policy.util';
import { Injectable, BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AuditAction, BalanceFieldAffected, LeaveApprovalDecision, LeaveRequestStatus, LeaveTransactionType, AttendanceStatus } from '../../../generated/prisma/enums';
import { Prisma } from '../../../generated/prisma/client';
import { ReviewLeaveRequestDto } from '../dto/review-leave-request.dto';
import { calculateAvailableBalance, getDatesInRange, parseDateOnly } from '../utils/leave.util';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';

@Injectable()
export class LeaveReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Approves or rejects a pending leave request with attendance integration.
   */
  async reviewLeaveRequest(requestId: string, dto: ReviewLeaveRequestDto, actorUserId: string) {
    const isApproved = dto.decision === LeaveApprovalDecision.APPROVED;

    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Lock leave request
      const lockedReq = await tx.$queryRaw<any[]>`
        SELECT * FROM leave_requests WHERE id = ${requestId} FOR UPDATE
      `;
      if (!lockedReq || lockedReq.length === 0) {
        throw new NotFoundException('The requested leave application could not be found.');
      }

      const req = lockedReq[0];
      const reviewBlock = leaveReviewBlock(req.status, req.user_id, actorUserId);
      if (reviewBlock === 'STATUS') {
        throw new BadRequestException(
          `Leave request is no longer pending (current status: ${req.status}).`,
        );
      }

      // Anti-self-approval validation
      if (reviewBlock === 'SELF') {
        throw new ForbiddenException(
          'Anti-self-approval violation: You cannot approve or reject your own leave request.',
        );
      }

      const targetUserId = req.user_id;
      const leaveTypeId = req.leave_type_id;
      const totalDays = Number(req.total_days);
      const year = new Date(req.start_date).getUTCFullYear();

      // Fetch leave type
      const leaveType = await tx.leaveType.findUnique({ where: { id: leaveTypeId } });
      const isPaid = leaveType?.isPaid ?? true;

      // 2. Lock LeaveBalance
      const lockedBalances = await tx.$queryRaw<any[]>`
        SELECT * FROM leave_balances
        WHERE user_id = ${targetUserId} AND leave_type_id = ${leaveTypeId} AND year = ${year}
        FOR UPDATE
      `;
      const currentBalance = lockedBalances[0];
      if (!currentBalance) {
        throw new NotFoundException('Associated leave balance record not found.');
      }

      const allocated = Number(currentBalance.allocated_days);
      const carried = Number(currentBalance.carried_forward);
      const adjusted = Number(currentBalance.adjusted_days);
      const used = Number(currentBalance.used_days);
      const pending = Number(currentBalance.pending_days);

      let newPending = pending;
      let newUsed = used;
      let transactionType: LeaveTransactionType = LeaveTransactionType.UTILIZATION;
      let fieldAffected: BalanceFieldAffected = BalanceFieldAffected.USED;

      if (isApproved) {
        // Decrement pending hold, increment used days
        newPending = Math.max(0, pending - totalDays);
        newUsed = used + totalDays;
        transactionType = isPaid
          ? LeaveTransactionType.UTILIZATION
          : LeaveTransactionType.UNPAID_UTILIZATION;
      } else {
        // Rejection releases pending hold
        newPending = Math.max(0, pending - totalDays);
        transactionType = LeaveTransactionType.HOLD_RELEASE_REJECTED;
        fieldAffected = BalanceFieldAffected.PENDING_HOLD;
      }

      const newAvailable = calculateAvailableBalance(allocated, carried, adjusted, newUsed, newPending);
      const previousAvailable = calculateAvailableBalance(allocated, carried, adjusted, used, pending);

      // 3. Update Balance
      await tx.leaveBalance.update({
        where: { id: currentBalance.id },
        data: {
          pendingDays: new Prisma.Decimal(newPending),
          usedDays: new Prisma.Decimal(newUsed),
          version: { increment: 1 },
        },
      });

      // 4. Append Transaction Ledger
      await tx.leaveTransaction.create({
        data: {
          userId: targetUserId,
          leaveTypeId,
          leaveRequestId: req.id,
          transactionType,
          balanceFieldAffected: fieldAffected,
          amount: new Prisma.Decimal(totalDays),
          previousAllocated: new Prisma.Decimal(allocated),
          newAllocated: new Prisma.Decimal(allocated),
          previousCarriedForward: new Prisma.Decimal(carried),
          newCarriedForward: new Prisma.Decimal(carried),
          previousAdjusted: new Prisma.Decimal(adjusted),
          newAdjusted: new Prisma.Decimal(adjusted),
          previousUsed: new Prisma.Decimal(used),
          newUsed: new Prisma.Decimal(newUsed),
          previousPending: new Prisma.Decimal(pending),
          newPending: new Prisma.Decimal(newPending),
          previousAvailable: new Prisma.Decimal(previousAvailable),
          newAvailable: new Prisma.Decimal(newAvailable),
          reason: isApproved
            ? `Approved leave request ${req.request_number}`
            : `Rejected leave request ${req.request_number}: ${dto.comments || 'No comment'}`,
          createdById: actorUserId,
        },
      });

      // 5. Update LeaveApproval decision
      await tx.leaveApproval.updateMany({
        where: { leaveRequestId: req.id, level: 1 },
        data: {
          decision: dto.decision,
          comments: dto.comments?.trim() || null,
          decidedAt: new Date(),
        },
      });

      // 6. Update LeaveRequest status
      const updatedReq = await tx.leaveRequest.update({
        where: { id: req.id },
        data: {
          status: isApproved ? LeaveRequestStatus.APPROVED : LeaveRequestStatus.REJECTED,
          reviewedByUserId: actorUserId,
          reviewedAt: new Date(),
          managerNotes: dto.comments?.trim() || null,
        },
      });

      // 7. ATTENDANCE INTEGRATION (Phase 9.4)
      if (isApproved) {
        const leaveDates = getDatesInRange(new Date(req.start_date), new Date(req.end_date));
        const defaultShift = await tx.shiftDefinition.findFirst();

        for (const dateStr of leaveDates) {
          const attDate = parseDateOnly(dateStr);

          // Find active shift assignment or default
          const assignment = await tx.employeeShiftAssignment.findFirst({
            where: {
              userId: targetUserId,
              startDate: { lte: attDate },
              OR: [{ endDate: null }, { endDate: { gte: attDate } }],
            },
            include: { shiftDefinition: true },
            orderBy: { startDate: 'desc' },
          });

          const activeShiftDef = assignment?.shiftDefinition ?? defaultShift;

          const existingRecord = await tx.attendanceRecord.findUnique({
            where: {
              unique_user_daily_attendance: {
                userId: targetUserId,
                attendanceDate: attDate,
              },
            },
          });

          if (existingRecord) {
            // Update status to ON_LEAVE without deleting any prior punches or breaks
            await tx.attendanceRecord.update({
              where: { id: existingRecord.id },
              data: {
                status: AttendanceStatus.ON_LEAVE,
                version: { increment: 1 },
              },
            });
          } else if (activeShiftDef) {
            // Create attendance record placeholder marking ON_LEAVE
            const shiftStart = new Date(`${dateStr}T${activeShiftDef.startTime}:00.000Z`);
            const shiftEnd = new Date(`${dateStr}T${activeShiftDef.endTime}:00.000Z`);

            await tx.attendanceRecord.create({
              data: {
                userId: targetUserId,
                shiftDefinitionId: activeShiftDef.id,
                attendanceDate: attDate,
                status: AttendanceStatus.ON_LEAVE,
                shiftStartTimeSnapshot: shiftStart,
                shiftEndTimeSnapshot: shiftEnd,
                isOvernightSnapshot: activeShiftDef.isOvernight,
                halfDayThresholdSecondsSnapshot: activeShiftDef.halfDayThresholdMinutes * 60,
                fullDayThresholdSecondsSnapshot: activeShiftDef.fullDayThresholdMinutes * 60,
                overtimeThresholdSecondsSnapshot: activeShiftDef.overtimeThresholdMinutes * 60,
                allowMultipleSessionsSnapshot: activeShiftDef.allowMultipleSessions,
                breakPolicySnapshot: activeShiftDef.breakPolicySnapshot || '{}',
              },
            });
          }
        }
      }

      return updatedReq;
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.STATUS_CHANGE,
      module: 'leave',
      entityType: 'LeaveRequest',
      entityId: requestId,
      newValues: result,
    });

    return result;
  }
}
