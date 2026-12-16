import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../src/database/prisma.service';
import { AttendanceSessionStatus, AttendanceStatus, OvertimeApprovalStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';
import { AttendanceCalculationService } from '../../src/modules/attendance/services/attendance-calculation.service';

export class Fixture {
  app!: INestApplication;
  prisma!: PrismaService;
  jwtService!: JwtService;
  calcService!: AttendanceCalculationService;
  superAdminToken!: string;
  superAdminId!: string;
  employeeToken!: string;
  employeeId!: string;
  managerToken!: string;
  managerId!: string;
  testShiftId!: string;
  createdRecordIds: string[] = [];
  createdOvertimeIds: string[] = [];
  createdPmUserId: string | null = null;
  defaultBreakPolicy = {
      paidAllowanceMinutes: 60,
      breakTypes: [
        { code: 'TEA', name: 'Tea Break', maxDurationMinutes: 15, isPaid: true },
        { code: 'LUNCH', name: 'Lunch Break', maxDurationMinutes: 45, isPaid: true },
        { code: 'UNPAID_EXTRA', name: 'Extra Break', maxDurationMinutes: 60, isPaid: false },
      ],
    };

  async createTestRecord(options: {
    dateStr: string;
    shiftStartTime?: string; // e.g. "09:00:00"
    shiftEndTime?: string; // e.g. "18:00:00"
    halfDaySeconds?: number;
    fullDaySeconds?: number;
    paidAllowanceMinutes?: number;
    allowMultipleSessions?: boolean;
    userId?: string;
  }) {
    const {
      dateStr,
      shiftStartTime = '09:00:00',
      shiftEndTime = '18:00:00',
      halfDaySeconds = 14400,
      fullDaySeconds = 28800,
      paidAllowanceMinutes = 60,
      allowMultipleSessions = true,
      userId = this.employeeId,
    } = options;

    const attendanceDate = parseDateOnly(dateStr);

    // Clean up any pre-existing record on this date
    const existing = await this.prisma.attendanceRecord.findUnique({
      where: {
        unique_user_daily_attendance: {
          userId,
          attendanceDate,
        },
      },
    });
    if (existing) {
      await this.prisma.attendanceBreak.deleteMany({ where: { attendanceRecordId: existing.id } });
      await this.prisma.attendanceSession.deleteMany({ where: { attendanceRecordId: existing.id } });
      await this.prisma.attendanceRecord.delete({ where: { id: existing.id } });
    }

    const policy = {
      paidAllowanceMinutes,
      breakTypes: this.defaultBreakPolicy.breakTypes,
    };

    const record = await this.prisma.attendanceRecord.create({
      data: {
        userId,
        shiftDefinitionId: this.testShiftId,
        attendanceDate,
        status: AttendanceStatus.PENDING_RECONCILIATION,
        shiftStartTimeSnapshot: new Date(`${dateStr}T${shiftStartTime}.000Z`),
        shiftEndTimeSnapshot: new Date(`${dateStr}T${shiftEndTime}.000Z`),
        isOvernightSnapshot: false,
        halfDayThresholdSecondsSnapshot: halfDaySeconds,
        fullDayThresholdSecondsSnapshot: fullDaySeconds,
        overtimeThresholdSecondsSnapshot: 32400,
        allowMultipleSessionsSnapshot: allowMultipleSessions,
        breakPolicySnapshot: JSON.stringify(policy),
      },
    });

    this.createdRecordIds.push(record.id);
    return record;
  }

  async createSession(options: {
    recordId: string;
    checkIn: string; // ISO string
    checkOut?: string | null; // ISO string or null
    status?: AttendanceSessionStatus;
    userId?: string;
  }) {
    const { recordId, checkIn, checkOut = null, status, userId = this.employeeId } = options;
    const inDate = new Date(checkIn);
    const outDate = checkOut ? new Date(checkOut) : null;
    const dur = outDate ? Math.floor((outDate.getTime() - inDate.getTime()) / 1000) : null;

    return this.prisma.attendanceSession.create({
      data: {
        attendanceRecordId: recordId,
        userId,
        rawCheckInAt: inDate,
        rawCheckOutAt: outDate,
        checkInAt: inDate,
        checkOutAt: outDate,
        durationSeconds: dur,
        status: status ?? (outDate ? AttendanceSessionStatus.COMPLETED : AttendanceSessionStatus.ACTIVE),
      },
    });
  }

  async createBreak(options: {
    recordId: string;
    start: string; // ISO string
    end?: string | null; // ISO string or null
    breakType?: string;
    userId?: string;
  }) {
    const { recordId, start, end = null, breakType = 'TEA', userId = this.employeeId } = options;
    return this.prisma.attendanceBreak.create({
      data: {
        attendanceRecordId: recordId,
        userId,
        breakTypeId: breakType,
        startedAt: new Date(start),
        endedAt: end ? new Date(end) : null,
        paidDurationSeconds: 0,
        unpaidDurationSeconds: 0,
      },
    });
  }

  async createOvertime(options: {
    dateStr: string;
    start: string;
    end: string;
    status?: OvertimeApprovalStatus;
    userId?: string;
  }) {
    const { dateStr, start, end, status = OvertimeApprovalStatus.APPROVED, userId = this.employeeId } = options;
    const inDate = new Date(start);
    const outDate = new Date(end);
    const minutes = Math.floor((outDate.getTime() - inDate.getTime()) / 60000);

    const ot = await this.prisma.attendanceOvertimeRequest.create({
      data: {
        userId,
        attendanceDate: parseDateOnly(dateStr),
        startTime: inDate,
        endTime: outDate,
        approvedDurationMinutes: minutes,
        reason: 'Phase 6.2.4 overtime test',
        status,
        reviewedByUserId: this.superAdminId,
        reviewedAt: new Date(),
      },
    });

    this.createdOvertimeIds.push(ot.id);
    return ot;
  }
}
