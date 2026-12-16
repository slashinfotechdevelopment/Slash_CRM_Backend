import { recognizedHoliday, weeklyOffDays } from '../utils/leave-calendar-rules.util';
import { Injectable, BadRequestException } from '@nestjs/common';
import { RecordStatus } from '../../../generated/prisma/enums';
import { formatDateOnly, getDatesInRange, parseDateOnly } from '../utils/leave.util';
import { PrismaService } from '../../../database/prisma.service';

@Injectable()
export class LeaveWorkdayService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Resolves applicable weekly-off days for a user on a specific date.
   * Priority: USER_OVERRIDE > DEPARTMENT > LOCATION > GLOBAL (fallback: [0] Sunday)
   */
  async getEffectiveWeeklyOffDays(userId: string, date: Date): Promise<number[]> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        departments: true,
        employeeProfile: true,
      },
    });

    const userDeptId = user?.departments[0]?.departmentId;

    const policies = await this.prisma.weeklyOffPolicy.findMany({
      where: {
        status: RecordStatus.ACTIVE,
        effectiveFrom: { lte: date },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: date } }],
      },
      orderBy: { createdAt: 'desc' },
    });

    return weeklyOffDays(policies, userId, userDeptId, user?.employeeProfile?.notes);
  }

  /**
   * Checks whether a specific date is a recognized holiday for the given user.
   */
  async isDateHoliday(userId: string, date: Date): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { departments: true },
    });
    const userDeptId = user?.departments[0]?.departmentId;

    const holidays = await this.prisma.holiday.findMany({
      where: {
        date,
        status: RecordStatus.ACTIVE,
      },
    });

    return recognizedHoliday(holidays, userDeptId);
  }

  /**
   * Helper to calculate working leave days excluding weekly offs and holidays.
   */
  async calculateWorkingDays(userId: string, policy: { excludeWeeklyOffs: boolean; excludeHolidays: boolean; allowHalfDay: boolean }, startDate: Date, endDate: Date, isHalfDay: boolean): Promise<{ totalDays: number; dates: string[] }> {
    if (isHalfDay) {
      if (!policy.allowHalfDay) {
        throw new BadRequestException('Half-day leave is not permitted under this policy.');
      }
      if (startDate.getTime() !== endDate.getTime()) {
        throw new BadRequestException('startDate and endDate must be identical for half-day leave.');
      }
      return { totalDays: 0.5, dates: [formatDateOnly(startDate)] };
    }

    const allDates = getDatesInRange(startDate, endDate);
    const applicableDates: string[] = [];
    const weeklyOffs = await this.getEffectiveWeeklyOffDays(userId, startDate);

    for (const dStr of allDates) {
      const d = parseDateOnly(dStr);
      const dayOfWeek = d.getUTCDay();

      if (policy.excludeWeeklyOffs && weeklyOffs.includes(dayOfWeek)) {
        continue;
      }

      if (policy.excludeHolidays && (await this.isDateHoliday(userId, d))) {
        continue;
      }

      applicableDates.push(dStr);
    }

    return { totalDays: applicableDates.length, dates: applicableDates };
  }
}
