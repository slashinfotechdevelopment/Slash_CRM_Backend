import { LeaveRequestStatus, RecordStatus } from '../../generated/prisma/enums';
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
    it('should allow unpaid leave (LOP) without requiring prior quota balance', async () => {
      prisma.leaveType.findUnique.mockResolvedValue({
        id: 'lt_lop',
        isPaid: false,
        status: RecordStatus.ACTIVE,
        policies: [
          {
            id: 'lp_lop_1',
            version: 1,
            annualAllocation: new Prisma.Decimal(0),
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
        totalDays: 3,
        dates: ['2026-11-20', '2026-11-21', '2026-11-22'],
      });

      prisma.leaveBalance.findUnique.mockResolvedValue(null);
      prisma.leaveBalance.create.mockResolvedValue({
        id: 'lb_lop',
        allocated_days: 0,
        carried_forward: 0,
        adjusted_days: 0,
        used_days: 0,
        pending_days: 0,
      });

      prisma.$queryRaw.mockResolvedValue([
        {
          id: 'lb_lop',
          allocated_days: 0,
          carried_forward: 0,
          adjusted_days: 0,
          used_days: 0,
          pending_days: 0,
        },
      ]);

      prisma.leaveBalance.update.mockResolvedValue({ id: 'lb_lop', pendingDays: 3 });
      prisma.leaveRequest.create.mockResolvedValue({
        id: 'req_lop_123',
        requestNumber: 'LR-LOP-TEST',
        status: LeaveRequestStatus.PENDING,
      });
      prisma.employeeProfile.findUnique.mockResolvedValue({ reportingToId: 'manager_1' });
      prisma.user.findFirst.mockResolvedValue({ id: 'manager_1' });

      const res = await services.applicationService.applyLeaveRequest(
        {
          leaveTypeId: 'lt_lop',
          startDate: '2026-11-20',
          endDate: '2026-11-22',
          reason: 'Emergency absence',
        },
        'user_1',
      );

      expect(res.id).toBe('req_lop_123');
      expect(prisma.leaveRequest.create).toHaveBeenCalled();
    });
  });
});
