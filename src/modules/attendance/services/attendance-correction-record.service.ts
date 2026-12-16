import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AttendanceShiftQueryService } from './attendance-shift-query.service';
import { AttendanceStatus } from '../../../generated/prisma/enums';
import { createAsiaKolkataDateTime } from '../utils/attendance-calendar.util';

@Injectable()
export class AttendanceCorrectionRecordService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shiftsService: AttendanceShiftQueryService,
  ) {}

  async loadForRequest(userId: string, attendanceDate: Date, dateText: string) {
    // Ensure AttendanceRecord exists for this date; if not, initialize one
    let record = await this.prisma.attendanceRecord.findUnique({
      where: {
        unique_user_daily_attendance: {
          userId,
          attendanceDate,
        },
      },
    });

    if (!record) {
      // Find shift assignment for user on this date
      const activeShift = await this.shiftsService.getEffectiveShiftForDate(
        userId,
        attendanceDate,
      );
      if (!activeShift) {
        throw new BadRequestException(
          `No active shift assignment found for user on ${dateText}.`,
        );
      }
      const shiftDef = activeShift.shiftDefinition;

      const shiftStart = createAsiaKolkataDateTime(
        dateText,
        shiftDef.startTime,
        false,
      );
      const shiftEnd = createAsiaKolkataDateTime(
        dateText,
        shiftDef.endTime,
        shiftDef.isOvernight,
      );

      record = await this.prisma.attendanceRecord.create({
        data: {
          userId,
          shiftDefinitionId: shiftDef.id,
          attendanceDate,
          status: AttendanceStatus.PENDING_RECONCILIATION,
          shiftStartTimeSnapshot: shiftStart,
          shiftEndTimeSnapshot: shiftEnd,
          isOvernightSnapshot: shiftDef.isOvernight,
          halfDayThresholdSecondsSnapshot: shiftDef.halfDayThresholdMinutes * 60,
          fullDayThresholdSecondsSnapshot: shiftDef.fullDayThresholdMinutes * 60,
          overtimeThresholdSecondsSnapshot: shiftDef.overtimeThresholdMinutes * 60,
          allowMultipleSessionsSnapshot: shiftDef.allowMultipleSessions,
          breakPolicySnapshot: (() => {
            try {
              const p = JSON.parse(shiftDef.breakPolicySnapshot);
              p.autoCloseGraceMinutes = shiftDef.autoCloseGraceMinutes ?? 30;
              return JSON.stringify(p);
            } catch {
              return shiftDef.breakPolicySnapshot;
            }
          })(),
        },
      });
    }
    return record;
  }
}
