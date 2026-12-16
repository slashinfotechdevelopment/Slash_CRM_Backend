import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { RoleQueryRepository } from '../repositories/role-query.repository';
import { RoleDelegationService } from '../services/role-delegation.service';
import { RoleLifecycleService } from '../services/role-lifecycle.service';
import { RoleGrantService } from '../services/role-grant.service';

export async function createRoleFixture() {
  const prisma: any = {
      role: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
      },
      permission: {
        count: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
      },
      rolePermission: {
        create: jest.fn(),
        deleteMany: jest.fn(),
        upsert: jest.fn(),
        delete: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
      },
      userRole: {
        count: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
      userPermission: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      $transaction: jest.fn().mockImplementation(async (callback) => callback(prisma)),
    };
  const auditService = {
      logAudit: jest.fn().mockResolvedValue(undefined),
    };
  const module: TestingModule = await Test.createTestingModule({
      providers: [
        RoleQueryRepository,
        RoleDelegationService,
        RoleLifecycleService,
        RoleGrantService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: auditService },
      ],
    }).compile();
  return { prisma, auditService,
      roleQueryRepository: module.get(RoleQueryRepository),
      roleDelegationService: module.get(RoleDelegationService),
      roleLifecycleService: module.get(RoleLifecycleService),
      roleGrantService: module.get(RoleGrantService),
    };
}
