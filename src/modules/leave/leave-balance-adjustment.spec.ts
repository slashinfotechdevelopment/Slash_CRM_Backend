import { BalanceFieldAffected, LeaveTransactionType } from '../../generated/prisma/enums';
import { Prisma } from '../../generated/prisma/client';
import { createLeaveServiceFixture } from './utils/leave-service-fixture.util';

describe('Leave Management Subsystem (Phase 9)', () => {
  let services: Awaited<ReturnType<typeof createLeaveServiceFixture>>['services'];
  let prisma: any;

  beforeEach(async () => {
    ({ services, prisma } = await createLeaveServiceFixture());
  });

  // =========================================================================
  // 7. MANUAL HR BALANCE ADJUSTMENT
  // =========================================================================
  describe('adjustLeaveBalance', () => {
    it('should adjust balance and write MANUAL_ADJUSTMENT_CREDIT ledger entry', async () => {
      prisma.leaveBalance.findUnique.mockResolvedValue({ id: 'lb_1' });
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

      prisma.leaveBalance.update.mockResolvedValue({ id: 'lb_1', adjustedDays: 2 });

      await services.balanceService.adjustLeaveBalance(
        {
          userId: 'user_1',
          leaveTypeId: 'lt_comp_off',
          year: 2026,
          adjustedDays: 2,
          reason: 'Comp-off credit for weekend server maintenance',
        },
        'hr_admin_1',
      );

      expect(prisma.leaveBalance.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ adjustedDays: new Prisma.Decimal(2) }),
        }),
      );
      expect(prisma.leaveTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            transactionType: LeaveTransactionType.MANUAL_ADJUSTMENT_CREDIT,
            balanceFieldAffected: BalanceFieldAffected.ADJUSTED,
            amount: new Prisma.Decimal(2),
          }),
        }),
      );
    });
  });
});
