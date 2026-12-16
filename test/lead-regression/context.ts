import type { INestApplication } from '@nestjs/common';
import type { PrismaService } from '../../src/database/prisma.service';

export interface LeadRegressionContext {
  app: INestApplication;
  prisma: PrismaService;
  superAdminToken: string;
  adminToken: string;
  salesToken: string;
  clientToken: string;
  salesUserId: string;
  adminUserId: string;
  superAdminUserId: string;
  createdLeadIds: string[];
}
