import { AttendanceStatus, LeaveCancellationStatus, LeaveRequestStatus, LeaveTransactionType } from '../../generated/prisma/enums';
import { Prisma } from '../../generated/prisma/client';
import { createLeaveServiceFixture } from './utils/leave-service-fixture.util';

describe('Leave Management Subsystem (Phase 9)', () => {
  let services: Awaited<ReturnType<typeof createLeaveServiceFixture>>['services'];
  let prisma: any;

  beforeEach(async () => {
    ({ services, prisma } = await createLeaveServiceFixture());
  });

  // =========================================================================
  // 5. CANCELLATION WORKFLOW
  // =========================================================================
  describe('cancelLeaveRequest', () => {
    it('should immediately self-cancel pending leave and release hold', async () => {
      prisma.leaveRequest.findUnique.mockResolvedValue({
        id: 'req_pending',
        requestNumber: 'LR-PENDING-1',
        userId: 'user_1',
        leaveTypeId: 'lt_casual',
        startDate: new Date('2026-11-20'),
        totalDays: new Prisma.Decimal(2),
        status: LeaveRequestStatus.PENDING,
      });

      prisma.$queryRaw.mockResolvedValue([
        {
          id: 'lb_1',
          allocated_days: 12,
          carried_forward: 0,
          adjusted_days: 0,
          used_days: 0,
          pending_days: 2,
        },
      ]);

      prisma.leaveBalance.update.mockResolvedValue({ id: 'lb_1' });
      prisma.leaveRequest.update.mockResolvedValue({
        id: 'req_pending',
        status: LeaveRequestStatus.CANCELLED,
      });

      const res = await services.cancellationService.cancelLeaveRequest(
        'req_pending',
        { reason: 'Plans changed' },
        'user_1',
      );

      expect(res.message).toContain('cancelled successfully');
      expect(prisma.leaveTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            transactionType: LeaveTransactionType.HOLD_RELEASE_CANCELLED,
          }),
        }),
      );
    });

    it('should submit cancellation request for administrative review if leave is approved', async () => {
      prisma.leaveRequest.findUnique.mockResolvedValue({
        id: 'req_approved',
        status: LeaveRequestStatus.APPROVED,
      });
      prisma.leaveCancellationRequest.findFirst.mockResolvedValue(null);
      prisma.leaveCancellationRequest.create.mockResolvedValue({
        id: 'canc_req_1',
        status: LeaveCancellationStatus.PENDING,
      });

      const res = await services.cancellationService.cancelLeaveRequest(
        'req_approved',
        { reason: 'Trip cancelled' },
        'user_1',
      );

      expect(res.message).toContain('submitted for administrative review');
      expect(prisma.leaveCancellationRequest.create).toHaveBeenCalled();
    });
  });

  // =========================================================================
  // 6. CANCELLATION REVIEW & BALANCE RESTORATION
  // =========================================================================
  describe('reviewCancellationRequest', () => {
    it('should restore usedDays, log REVERSAL_CANCELLATION, and revert attendance to PENDING_RECONCILIATION', async () => {
      prisma.leaveCancellationRequest.findUnique.mockResolvedValue({
        id: 'canc_1',
        status: LeaveCancellationStatus.PENDING,
        leaveRequest: {
          id: 'req_123',
          userId: 'user_1',
          leaveTypeId: 'lt_casual',
          startDate: new Date('2026-11-20'),
          endDate: new Date('2026-11-20'),
          totalDays: new Prisma.Decimal(1),
        },
      });

      prisma.$queryRaw.mockResolvedValue([
        {
          id: 'lb_1',
          allocated_days: 12,
          carried_forward: 0,
          adjusted_days: 0,
          used_days: 1,
          pending_days: 0,
        },
      ]);

      prisma.leaveBalance.update.mockResolvedValue({ id: 'lb_1' });
      prisma.leaveRequest.update.mockResolvedValue({ id: 'req_123', status: LeaveRequestStatus.CANCELLED });
      prisma.attendanceRecord.findUnique.mockResolvedValue({
        id: 'att_1',
        status: AttendanceStatus.ON_LEAVE,
        sessions: [],
      });
      prisma.attendanceRecord.update.mockResolvedValue({ id: 'att_1' });
      prisma.leaveCancellationRequest.update.mockResolvedValue({
        id: 'canc_1',
        status: LeaveCancellationStatus.APPROVED,
      });

      const res = await services.cancellationService.reviewCancellationRequest(
        'canc_1',
        { decision: LeaveCancellationStatus.APPROVED, reviewerNotes: 'Restored' },
        'manager_1',
      );

      expect(res.status).toBe(LeaveCancellationStatus.APPROVED);
      expect(prisma.leaveBalance.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ usedDays: new Prisma.Decimal(0) }),
        }),
      );
      expect(prisma.leaveTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            transactionType: LeaveTransactionType.REVERSAL_CANCELLATION,
          }),
        }),
      );
      expect(prisma.attendanceRecord.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: AttendanceStatus.PENDING_RECONCILIATION }),
        }),
      );
    });
  });
});
