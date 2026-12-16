import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../src/database/prisma.service';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';

export class Fixture {
  app!: INestApplication;
  prisma!: PrismaService;
  jwtService!: JwtService;
  superAdminToken!: string;
  superAdminId!: string;
  hrToken!: string;
  hrId!: string;
  managerToken!: string;
  managerId!: string;
  employeeToken!: string;
  employeeId!: string;
  otherEmployeeToken!: string;
  otherEmployeeId!: string;
  testShiftId!: string;
  testShiftCode!: string;
  createdRecordIds: string[] = [];
  createdRunIds: string[] = [];
  createdShiftIds: string[] = [];
  createdAssignmentIds: string[] = [];
  createdOvertimeIds: string[] = [];
  createdWfhIds: string[] = [];

  createRecordSnapshotData(dateStr: string) {
    return {
      shiftStartTimeSnapshot: new Date(`${dateStr}T03:30:00.000Z`), // 09:00 IST
      shiftEndTimeSnapshot: new Date(`${dateStr}T12:30:00.000Z`), // 18:00 IST
      halfDayThresholdSecondsSnapshot: 14400,
      fullDayThresholdSecondsSnapshot: 28800,
      overtimeThresholdSecondsSnapshot: 32400,
      allowMultipleSessionsSnapshot: true,
      breakPolicySnapshot: JSON.stringify({
        paidAllowanceMinutes: 60,
        autoCloseGraceMinutes: 30,
        breakTypes: [
          { code: 'TEA', breakTypeId: 'TEA', id: 'TEA', name: 'Tea Break', maxDurationMinutes: 15, isPaid: true },
          { code: 'LUNCH', breakTypeId: 'LUNCH', id: 'LUNCH', name: 'Lunch Break', maxDurationMinutes: 45, isPaid: true },
        ],
      }),
    };
  }

  async purgeTestData() {
    const testUserIds = [this.employeeId, this.managerId, this.hrId, this.otherEmployeeId, this.superAdminId].filter(Boolean);
    if (testUserIds.length === 0) return;

    const testDates = [
      parseDateOnly('2026-09-01'),
      parseDateOnly('2026-09-02'),
      parseDateOnly('2026-09-03'),
      parseDateOnly('2026-09-04'),
      parseDateOnly('2026-09-05'),
      parseDateOnly('2026-09-06'),
      parseDateOnly('2026-09-07'),
      parseDateOnly('2026-09-08'),
      parseDateOnly('2026-09-09'),
      parseDateOnly('2026-09-10'),
      parseDateOnly('2026-09-11'),
      parseDateOnly('2026-09-12'),
      parseDateOnly('2026-09-13'),
      parseDateOnly(new Date()),
    ];

    const records = await this.prisma.attendanceRecord.findMany({
      where: {
        userId: { in: testUserIds },
        attendanceDate: { in: testDates },
      },
      select: { id: true },
    });
    const ids = records.map((r) => r.id);
    if (ids.length > 0) {
      await this.prisma.attendanceAnomaly.deleteMany({ where: { attendanceRecordId: { in: ids } } });
      await this.prisma.attendanceBreak.deleteMany({ where: { attendanceRecordId: { in: ids } } });
      await this.prisma.attendanceCorrectionRequest.deleteMany({ where: { attendanceRecordId: { in: ids } } });
      await this.prisma.attendanceSession.deleteMany({ where: { attendanceRecordId: { in: ids } } });
      await this.prisma.attendanceRecord.deleteMany({ where: { id: { in: ids } } });
    }

    await this.prisma.attendanceBreak.deleteMany({ where: { userId: { in: testUserIds } } });
    await this.prisma.attendanceCorrectionRequest.deleteMany({
      where: { userId: { in: testUserIds }, attendanceSessionId: { not: null } },
    });
    await this.prisma.attendanceSession.deleteMany({ where: { userId: { in: testUserIds } } });
    await this.prisma.attendanceOvertimeRequest.deleteMany({ where: { userId: { in: testUserIds } } });
    await this.prisma.attendanceWfhRequest.deleteMany({ where: { userId: { in: testUserIds } } });
    await this.prisma.attendanceReconciliationRun.deleteMany({
      where: { targetDate: { in: testDates } },
    });
  }
}
