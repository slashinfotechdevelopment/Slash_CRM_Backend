import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../src/database/prisma.service';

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
  newlyCreatedOtherEmpId: string | null = null;
  createdShiftId!: string;
  secondaryShiftId!: string;
  assignmentId1!: string;
  assignmentId2!: string;
}
