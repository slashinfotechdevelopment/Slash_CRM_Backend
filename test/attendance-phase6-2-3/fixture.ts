import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../src/database/prisma.service';
import { getAsiaKolkataDateString, parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';

export class Fixture {
  app!: INestApplication;
  prisma!: PrismaService;
  jwtService!: JwtService;
  superAdminToken!: string;
  superAdminId!: string;
  employeeToken!: string;
  employeeId!: string;
  otherEmployeeToken!: string;
  otherEmployeeId!: string;
  createdUserIds: string[] = [];
  sessionIds: string[] = [];
  singleSessionShiftId!: string;
  multiSessionShiftId!: string;
  overnightShiftId!: string;
  todayStr = getAsiaKolkataDateString(new Date());
  todayDate = parseDateOnly(this.todayStr);
}
