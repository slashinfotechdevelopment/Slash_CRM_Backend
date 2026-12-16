import { ForbiddenException } from '@nestjs/common';
import {
  AttendanceStatus,
  BalanceFieldAffected,
  LeaveApprovalDecision,
  LeaveRequestStatus,
  LeaveTransactionType,
} from '../../generated/prisma/enums';
import { Prisma } from '../../generated/prisma/client';
import { createLeaveServiceFixture } from './utils/leave-service-fixture.util';

describe('Leave Management Subsystem (Phase 9)', () => {
  let services: Awaited<ReturnType<typeof createLeaveServiceFixture>>['services'];
  let prisma: any;

  beforeEach(async () => {
    ({ services, prisma } = await createLeaveServiceFixture());
  });

  // =========================================================================
  // 4. APPROVAL WORKFLOW & ANTI-SELF-APPROVAL
  // =========================================================================
  describe('reviewLeaveRequest', () => {
    it('should throw ForbiddenException if approver attempts to self-approve', async () => {
      prisma.$queryRaw.mockResolvedValue([
        {
          id: 'req_123',
          user_id: 'user_1', // Applicant is user_1
          status: LeaveRequestStatus.PENDING,
        },
      ]);

      await expect(
        services.reviewService.reviewLeaveRequest(
          'req_123',
          { decision: LeaveApprovalDecision.APPROVED },
          'user_1', // Reviewer is also user_1
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should approve leave, decrement pending, increment used, log UTILIZATION, and mark attendance ON_LEAVE', async () => {
      prisma.$queryRaw
        .mockResolvedValueOnce([
          {
            id: 'req_123',
            request_number: 'LR-123',
            user_id: 'user_1',
            leave_type_id: 'lt_casual',
            total_days: 2,
            start_date: new Date('2026-11-20'),
            end_date: new Date('2026-11-21'),
            status: LeaveRequestStatus.PENDING,
          },
        ])
        .mockResolvedValueOnce([
          {
            id: 'lb_1',
            allocated_days: 12,
            carried_forward: 0,
            adjusted_days: 0,
            used_days: 0,
            pending_days: 2,
          },
        ]);

      prisma.leaveType.findUnique.mockResolvedValue({ id: 'lt_casual', isPaid: true });
      prisma.leaveBalance.update.mockResolvedValue({ id: 'lb_1' });
      prisma.leaveTransaction.create.mockResolvedValue({ id: 'tx_1' });
      prisma.leaveApproval.updateMany.mockResolvedValue({ count: 1 });
      prisma.leaveRequest.update.mockResolvedValue({ id: 'req_123', status: LeaveRequestStatus.APPROVED });
      prisma.shiftDefinition.findFirst.mockResolvedValue({
        id: 'shift_1',
        startTime: '09:00',
        endTime: '18:00',
        isOvernight: false,
        halfDayThresholdMinutes: 240,
        fullDayThresholdMinutes: 480,
        overtimeThresholdMinutes: 540,
        allowMultipleSessions: false,
        breakPolicySnapshot: '{}',
      });
      prisma.employeeShiftAssignment.findFirst.mockResolvedValue(null);
      prisma.attendanceRecord.findUnique.mockResolvedValue(null);
      prisma.attendanceRecord.create.mockResolvedValue({ id: 'att_1', status: AttendanceStatus.ON_LEAVE });

      const res = await services.reviewService.reviewLeaveRequest(
        'req_123',
        { decision: LeaveApprovalDecision.APPROVED, comments: 'Approved' },
        'manager_1',
      );

      expect(res.status).toBe(LeaveRequestStatus.APPROVED);
      expect(prisma.leaveBalance.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            pendingDays: new Prisma.Decimal(0),
            usedDays: new Prisma.Decimal(2),
          }),
        }),
      );
      expect(prisma.leaveTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            transactionType: LeaveTransactionType.UTILIZATION,
            balanceFieldAffected: BalanceFieldAffected.USED,
          }),
        }),
      );
      expect(prisma.attendanceRecord.create).toHaveBeenCalled();
    });

    it('should release pending hold on rejection without incrementing usedDays', async () => {
      prisma.$queryRaw
        .mockResolvedValueOnce([
          {
            id: 'req_123',
            request_number: 'LR-123',
            user_id: 'user_1',
            leave_type_id: 'lt_casual',
            total_days: 2,
            start_date: new Date('2026-11-20'),
            end_date: new Date('2026-11-21'),
            status: LeaveRequestStatus.PENDING,
          },
        ])
        .mockResolvedValueOnce([
          {
            id: 'lb_1',
            allocated_days: 12,
            carried_forward: 0,
            adjusted_days: 0,
            used_days: 0,
            pending_days: 2,
          },
        ]);

      prisma.leaveType.findUnique.mockResolvedValue({ id: 'lt_casual', isPaid: true });
      prisma.leaveBalance.update.mockResolvedValue({ id: 'lb_1' });
      prisma.leaveRequest.update.mockResolvedValue({ id: 'req_123', status: LeaveRequestStatus.REJECTED });

      const res = await services.reviewService.reviewLeaveRequest(
        'req_123',
        { decision: LeaveApprovalDecision.REJECTED, comments: 'Project deadline' },
        'manager_1',
      );

      expect(res.status).toBe(LeaveRequestStatus.REJECTED);
      expect(prisma.leaveBalance.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            pendingDays: new Prisma.Decimal(0),
            usedDays: new Prisma.Decimal(0),
          }),
        }),
      );
      expect(prisma.leaveTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            transactionType: LeaveTransactionType.HOLD_RELEASE_REJECTED,
            balanceFieldAffected: BalanceFieldAffected.PENDING_HOLD,
          }),
        }),
      );
    });
  });
});
