import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../../src/database/prisma.service';

export class Fixture {
  app!: INestApplication;
  prisma!: PrismaService;
  superAdminToken!: string;
  superAdminId!: string;
  createdEmployeeId!: string;
}
