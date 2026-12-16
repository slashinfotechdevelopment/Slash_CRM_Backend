import { BadRequestException, ConflictException } from '@nestjs/common';
import { BalanceFieldAffected, LeaveRequestStatus, LeaveTransactionType, RecordStatus } from '../../generated/prisma/enums';
import { Prisma } from '../../generated/prisma/client';
import { createLeaveServiceFixture } from './utils/leave-service-fixture.util';

describe('Leave Management Subsystem (Phase 9)', () => {
  let services: Awaited<ReturnType<typeof createLeaveServiceFixture>>['services'];
  let prisma: any;

  beforeEach(async () => {
    ({ services, prisma } = await createLeaveServiceFixture());
  });

  // =========================================================================
  // 3. LEAVE APPLICATION & CONCURRENCY
  // =========================================================================
  describe('applyLeaveRequest', () => {
    it('should throw ConflictException if request dates overlap an existing pending or approved request', async () => {
      prisma.leaveType.findUnique.mockResolvedValue({
        id: 'lt_casual',
        status: RecordStatus.ACTIVE,
        policies: [{ id: 'lp_1', version: 1, minNoticeDays: 0, requiresDocument: false }],
      });

      prisma.leaveRequest.findFirst.mockResolvedValue({
        id: 'existing_req_1',
        requestNumber: 'LR-20261120-1234',
        status: LeaveRequestStatus.PENDING,
      });

      await expect(
        services.applicationService.applyLeaveRequest(
          {
            leaveTypeId: 'lt_casual',
            startDate: '2026-11-20',
            endDate: '2026-11-22',
            reason: 'Vacation',
          },
          'user_1',
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw BadRequestException if paid leave has insufficient balance', async () => {
      prisma.leaveType.findUnique.mockResolvedValue({
        id: 'lt_casual',
        isPaid: true,
        status: RecordStatus.ACTIVE,
        policies: [
          {
            id: 'lp_1',
            version: 1,
            minNoticeDays: 0,
            requiresDocument: false,
            excludeWeeklyOffs: false,
            excludeHolidays: false,
            allowHalfDay: true,
          },
        ],
      });

      prisma.leaveRequest.findFirst.mockResolvedValue(null);
      jest.spyOn(services.workdayService, 'calculateWorkingDays').mockResolvedValue({
        totalDays: 5,
        dates: ['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24'],
      });

      // Mock balance with only 2 available days
      prisma.leaveBalance.findUnique.mockResolvedValue({
        id: 'lb_1',
        allocated_days: 12,
        carried_forward: 0,
        adjusted_days: 0,
        used_days: 10,
        pending_days: 0,
      });

      prisma.$queryRaw.mockResolvedValue([
        {
          id: 'lb_1',
          allocated_days: 12,
          carried_forward: 0,
          adjusted_days: 0,
          used_days: 10,
          pending_days: 0,
        },
      ]);

      await expect(
        services.applicationService.applyLeaveRequest(
          {
            leaveTypeId: 'lt_casual',
            startDate: '2026-11-20',
            endDate: '2026-11-24',
            reason: 'Vacation',
          },
          'user_1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if application exceeds maxDaysPerMonth limit', async () => {
      prisma.leaveType.findUnique.mockResolvedValue({
        id: 'lt_casual',
        name: 'Casual Leave',
        isPaid: true,
        status: RecordStatus.ACTIVE,
        policies: [
          {
            id: 'lp_1',
            version: 1,
            maxDaysPerMonth: new Prisma.Decimal(2),
            minNoticeDays: 0,
            requiresDocument: false,
            excludeWeeklyOffs: false,
            excludeHolidays: false,
            allowHalfDay: true,
          },
        ],
      });

      prisma.leaveRequest.findFirst.mockResolvedValue(null);
      jest.spyOn(services.workdayService, 'calculateWorkingDays').mockResolvedValue({
        totalDays: 2,
        dates: ['2026-11-20', '2026-11-21'],
      });

      // User already has 1 day pending in this month (1 + 2 = 3 > 2)
      prisma.leaveRequest.findMany.mockResolvedValue([
        { id: 'req_prev', totalDays: new Prisma.Decimal(1) },
      ]);

      await expect(
        services.applicationService.applyLeaveRequest(
          {
            leaveTypeId: 'lt_casual',
            startDate: '2026-11-20',
            endDate: '2026-11-21',
            reason: 'Extended break',
          },
          'user_1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should succeed, place pending hold, and log PENDING_HOLD ledger entry for sufficient paid leave balance', async () => {
      prisma.leaveType.findUnique.mockResolvedValue({
        id: 'lt_casual',
        isPaid: true,
        status: RecordStatus.ACTIVE,
        policies: [
          {
            id: 'lp_1',
            version: 1,
            minNoticeDays: 0,
            requiresDocument: false,
            excludeWeeklyOffs: false,
            excludeHolidays: false,
            allowHalfDay: true,
          },
        ],
      });

      prisma.leaveRequest.findFirst.mockResolvedValue(null);
      jest.spyOn(services.workdayService, 'calculateWorkingDays').mockResolvedValue({
        totalDays: 2,
        dates: ['2026-11-20', '2026-11-21'],
      });

      prisma.leaveBalance.findUnique.mockResolvedValue({
        id: 'lb_1',
        allocated_days: 12,
        carried_forward: 0,
        adjusted_days: 0,
        used_days: 0,
        pending_days: 0,
      });

      prisma.$queryRaw.mockResolvedValue([
        {
          id: 'lb_1',
          allocated_days: 12,
          carried_forward: 0,
          adjusted_days: 0,
          used_days: 0,
          pending_days: 0,
        },
      ]);

      prisma.leaveBalance.update.mockResolvedValue({ id: 'lb_1', pendingDays: 2 });
      prisma.leaveRequest.create.mockResolvedValue({
        id: 'req_123',
        requestNumber: 'LR-20261120-TEST',
        status: LeaveRequestStatus.PENDING,
      });
      prisma.employeeProfile.findUnique.mockResolvedValue({ reportingToId: 'manager_1' });
      prisma.user.findFirst.mockResolvedValue({ id: 'manager_1' });

      const res = await services.applicationService.applyLeaveRequest(
        {
          leaveTypeId: 'lt_casual',
          startDate: '2026-11-20',
          endDate: '2026-11-21',
          reason: 'Personal errands',
        },
        'user_1',
      );

      expect(res.id).toBe('req_123');
      expect(prisma.leaveBalance.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ pendingDays: new Prisma.Decimal(2) }),
        }),
      );
      expect(prisma.leaveTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            transactionType: LeaveTransactionType.PENDING_HOLD,
            balanceFieldAffected: BalanceFieldAffected.PENDING_HOLD,
          }),
        }),
      );
    });
  });
});
