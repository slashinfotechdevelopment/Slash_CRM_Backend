import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../src/database/prisma.service';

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
  overnightShiftId!: string;
  createdRecordIds: string[] = [];
  createdRunIds: string[] = [];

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
        breakTypes: [],
      }),
    };
  }

  createOvernightSnapshotData(dateStr: string) {
    const nextDay = new Date(`${dateStr}T00:00:00.000Z`);
    nextDay.setDate(nextDay.getDate() + 1);
    const nextDayStr = nextDay.toISOString().split('T')[0];

    return {
      shiftStartTimeSnapshot: new Date(`${dateStr}T14:30:00.000Z`), // 20:00 IST
      shiftEndTimeSnapshot: new Date(`${nextDayStr}T02:30:00.000Z`), // 08:00 IST next day
      isOvernightSnapshot: true,
      halfDayThresholdSecondsSnapshot: 14400,
      fullDayThresholdSecondsSnapshot: 28800,
      overtimeThresholdSecondsSnapshot: 32400,
      allowMultipleSessionsSnapshot: true,
      breakPolicySnapshot: JSON.stringify({
        paidAllowanceMinutes: 60,
        autoCloseGraceMinutes: 30,
        breakTypes: [],
      }),
    };
  }
}
