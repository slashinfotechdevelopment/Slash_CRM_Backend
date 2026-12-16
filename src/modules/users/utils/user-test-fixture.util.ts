import { Test, TestingModule } from '@nestjs/testing';
import { UserScopeService } from '../services/user-scope.service';
import { UserCreateService } from '../services/user-create.service';
import { UserReadService } from '../services/user-read.service';
import { UserUpdateService } from '../services/user-update.service';
import { UserLifecycleService } from '../services/user-lifecycle.service';
import { UserRoleAssignmentService } from '../services/user-role-assignment.service';
import { UserDepartmentAssignmentService } from '../services/user-department-assignment.service';
import { UserPermissionAssignmentService } from '../services/user-permission-assignment.service';
import { UserPermissionQueryService } from '../services/user-permission-query.service';
import { UserAdminProtectionRepository } from '../repositories/user-admin-protection.repository';
import { PrismaService } from '../../../database/prisma.service';
import { UserCodeService } from '../../../common/services/user-code.service';
import { AuditService } from '../../../common/audit/audit.service';
import { OtpService } from '../../auth/services/otp.service';
import { RoleDelegationService } from '../../roles/services/role-delegation.service';
import { DataScope } from '../../../generated/prisma/enums';

export async function createUsersServiceFixture() {
  let prisma: any;
  let userCodeService: any;
  let auditService: any;
  let otpService: any;
  let rolesService: any;

  prisma = {
    userType: {
      findFirst: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
    userSession: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    user: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    employeeProfile: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      upsert: jest.fn(),
    },
    clientProfile: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      upsert: jest.fn(),
    },
    media: {
      findFirst: jest.fn(),
    },
    role: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    permission: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    department: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    userRole: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      deleteMany: jest.fn(),
      delete: jest.fn(),
      findUnique: jest.fn(),
    },
    userDepartment: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      deleteMany: jest.fn(),
      delete: jest.fn(),
      findUnique: jest.fn(),
    },
    userPermission: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      deleteMany: jest.fn(),
    },
    $transaction: jest
      .fn()
      .mockImplementation(async (callback) => callback(prisma)),
  };

  userCodeService = {
    generateNextCode: jest.fn(),
  };

  auditService = {
    logAudit: jest.fn().mockResolvedValue(undefined),
    logActivity: jest.fn().mockResolvedValue(undefined),
  };

  otpService = {
    requestOtp: jest.fn().mockResolvedValue({ cooldownSecondsRemaining: 60 }),
  };

  rolesService = {
    getActorEffectivePermissions: jest
      .fn()
      .mockResolvedValue(new Set(['leads.view', 'leads.create'])),
  };

  const module: TestingModule = await Test.createTestingModule({
    providers: [
      UserScopeService,
      UserCreateService,
      UserReadService,
      UserUpdateService,
      UserLifecycleService,
      UserRoleAssignmentService,
      UserDepartmentAssignmentService,
      UserPermissionAssignmentService,
      UserPermissionQueryService,
      UserAdminProtectionRepository,
      { provide: PrismaService, useValue: prisma },
      { provide: UserCodeService, useValue: userCodeService },
      { provide: AuditService, useValue: auditService },
      { provide: OtpService, useValue: otpService },
      { provide: RoleDelegationService, useValue: rolesService },
    ],
  }).compile();

  const services = {
    userScopeService: module.get(UserScopeService),
    userCreateService: module.get(UserCreateService),
    userReadService: module.get(UserReadService),
    userUpdateService: module.get(UserUpdateService),
    userLifecycleService: module.get(UserLifecycleService),
    userRoleAssignmentService: module.get(UserRoleAssignmentService),
    userDepartmentAssignmentService: module.get(UserDepartmentAssignmentService),
    userPermissionAssignmentService: module.get(UserPermissionAssignmentService),
    userPermissionQueryService: module.get(UserPermissionQueryService),
  };

  return { services, prisma, userCodeService, auditService, otpService, rolesService };
}

export function allowScope(prisma: { userPermission: { findFirst: jest.Mock } }, code: string) {
  prisma.userPermission.findFirst.mockImplementation(async ({ where }) =>
    where.permission.code === code ? { effect: 'ALLOW', dataScope: DataScope.ALL } : null,
  );
}
