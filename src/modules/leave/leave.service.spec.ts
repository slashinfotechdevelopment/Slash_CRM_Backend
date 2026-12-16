import { BadRequestException } from '@nestjs/common';
import { calculateAvailableBalance, computeScopeKey, getDatesInRange, parseDateOnly } from './utils/leave.util';
import { WorkCalendarScope } from '../../generated/prisma/enums';
import { createLeaveServiceFixture } from './utils/leave-service-fixture.util';

describe('Leave Management Subsystem (Phase 9)', () => {
  let services: Awaited<ReturnType<typeof createLeaveServiceFixture>>['services'];

  beforeEach(async () => {
    ({ services } = await createLeaveServiceFixture());
  });

  // =========================================================================
  // 1. UTILS TESTS
  // =========================================================================
  describe('Leave Utilities', () => {
    it('should correctly calculate available balance using 6-bucket deterministic formula', () => {
      // Available = Allocated (12) + Carried (2) + Adjusted (1) - Used (3) - Pending (2) = 10
      const available = calculateAvailableBalance(12, 2, 1, 3, 2);
      expect(available).toBe(10);
    });

    it('should compute deterministic scopeKey for MySQL unique constraint', () => {
      const globalScope = computeScopeKey(WorkCalendarScope.GLOBAL);
      expect(globalScope).toEqual({ scopeKey: 'GLOBAL', scopeValue: 'GLOBAL' });

      const deptScope = computeScopeKey(WorkCalendarScope.DEPARTMENT, 'dept_eng');
      expect(deptScope).toEqual({ scopeKey: 'DEPT:dept_eng', scopeValue: 'dept_eng' });

      const locScope = computeScopeKey(WorkCalendarScope.LOCATION, null, 'bengaluru');
      expect(locScope).toEqual({ scopeKey: 'LOC:BENGALURU', scopeValue: 'BENGALURU' });

      const userScope = computeScopeKey(WorkCalendarScope.USER_OVERRIDE, null, null, 'usr_123');
      expect(userScope).toEqual({ scopeKey: 'USER:usr_123', scopeValue: 'usr_123' });
    });

    it('should reject invalid dates in parseDateOnly', () => {
      expect(() => parseDateOnly('invalid-date')).toThrow(BadRequestException);
      expect(() => parseDateOnly('2026-13-45')).toThrow(BadRequestException);
    });

    it('should generate all dates in range', () => {
      const dates = getDatesInRange(
        new Date('2026-11-20T00:00:00.000Z'),
        new Date('2026-11-22T00:00:00.000Z'),
      );
      expect(dates).toEqual(['2026-11-20', '2026-11-21', '2026-11-22']);
    });
  });

  // =========================================================================
  // 2. WORKING DAYS CALCULATION
  // =========================================================================
  describe('Working Days Calculation', () => {
    it('should exclude weekly offs (e.g. Sunday) when excludeWeeklyOffs is true', async () => {
      // Mock weekly-off policy returning Sunday (0)
      jest.spyOn(services.workdayService, 'getEffectiveWeeklyOffDays').mockResolvedValue([0]);
      jest.spyOn(services.workdayService, 'isDateHoliday').mockResolvedValue(false);

      // 2026-11-20 is Friday, 2026-11-21 is Saturday, 2026-11-22 is Sunday
      const policy = { excludeWeeklyOffs: true, excludeHolidays: true, allowHalfDay: true };
      const result = await services.workdayService.calculateWorkingDays(
        'user_1',
        policy,
        new Date('2026-11-20T00:00:00.000Z'),
        new Date('2026-11-22T00:00:00.000Z'),
        false,
      );

      // Friday + Saturday = 2 days (Sunday excluded)
      expect(result.totalDays).toBe(2);
      expect(result.dates).toEqual(['2026-11-20', '2026-11-21']);
    });

    it('should return 0.5 for valid half-day request on single date', async () => {
      const policy = { excludeWeeklyOffs: true, excludeHolidays: true, allowHalfDay: true };
      const result = await services.workdayService.calculateWorkingDays(
        'user_1',
        policy,
        new Date('2026-11-20T00:00:00.000Z'),
        new Date('2026-11-20T00:00:00.000Z'),
        true,
      );

      expect(result.totalDays).toBe(0.5);
    });

    it('should throw BadRequestException if half-day spans multiple days', async () => {
      const policy = { excludeWeeklyOffs: true, excludeHolidays: true, allowHalfDay: true };
      await expect(
        services.workdayService.calculateWorkingDays(
          'user_1',
          policy,
          new Date('2026-11-20T00:00:00.000Z'),
          new Date('2026-11-21T00:00:00.000Z'),
          true,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
