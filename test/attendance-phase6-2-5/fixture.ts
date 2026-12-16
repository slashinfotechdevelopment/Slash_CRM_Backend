import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../src/database/prisma.service';

export class Fixture {
  app!: INestApplication;
  prisma!: PrismaService;
  jwtService!: JwtService;
  superAdminToken!: string;
  superAdminId!: string;
  managerToken!: string;
  managerId!: string;
  employeeToken!: string;
  employeeId!: string;
  otherEmployeeToken!: string;
  otherEmployeeId!: string;
  testShiftId!: string;
  createdRecordIds: string[] = [];
  createdOvertimeIds: string[] = [];
  createdWfhIds: string[] = [];
  createdOtherUserId: string | null = null;
}
