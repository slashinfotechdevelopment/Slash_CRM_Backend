import { createTaskTestUser } from '../e2e/session-fixtures';
import { Test, TestingModule } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/database/prisma.service';
import { TransformInterceptor } from '../../src/common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { RecordStatus, DataScope, PermissionEffect } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerCases1(fixture: Fixture) {
  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    fixture.app = moduleFixture.createNestApplication();
    fixture.app.setGlobalPrefix('api');
    fixture.app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: false },
      }),
    );
    fixture.app.useGlobalInterceptors(new TransformInterceptor());
    fixture.app.useGlobalFilters(new HttpExceptionFilter());

    await fixture.app.init();

    fixture.prisma = fixture.app.get(PrismaService);
    fixture.jwtService = fixture.app.get(JwtService);


    // 1. Fetch or create Departments
    const deptA = await fixture.prisma.department.upsert({
      where: { code: 'E2E_TASK_DEPT_A' },
      update: {},
      create: { code: 'E2E_TASK_DEPT_A', name: 'Task Dept A' },
    });
    fixture.deptAId = deptA.id;

    const deptB = await fixture.prisma.department.upsert({
      where: { code: 'E2E_TASK_DEPT_B' },
      update: {},
      create: { code: 'E2E_TASK_DEPT_B', name: 'Task Dept B' },
    });
    fixture.deptBId = deptB.id;

    // Helper to generate tokens
    fixture.createTestUser = async (
      prefix: string,
      userTypeCode: 'SUPER_ADMIN' | 'EMPLOYEE' | 'CLIENT',
      deptId: string,
      roleCode: string,
    ) => {
      const result = await createTaskTestUser(fixture.prisma, fixture.jwtService, prefix, userTypeCode, deptId, roleCode);
      fixture.createdUserIds.push(result.user.id);
      return result;
    };

    // 2. Setup Super Admin
    let superAdmin = await fixture.prisma.user.findFirst({
      where: { userType: { code: 'SUPER_ADMIN' }, status: RecordStatus.ACTIVE },
    });
    if (!superAdmin) {
      const saType = await fixture.prisma.userType.findUniqueOrThrow({ where: { code: 'SUPER_ADMIN' } });
      superAdmin = await fixture.prisma.user.create({
        data: {
          userCode: 'SA_E2E_MAIN',
          userTypeId: saType.id,
          name: 'Super Admin E2E',
          email: 'sa_e2e_main@testslash.com',
          status: RecordStatus.ACTIVE,
        },
      });
      fixture.createdUserIds.push(superAdmin.id);
    }
    fixture.superAdminId = superAdmin.id;
    const saSession = await fixture.prisma.userSession.create({
      data: {
        userId: superAdmin.id,
        refreshTokenHash: 'sa_hash_' + Date.now(),
        status: 'ACTIVE',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });
    fixture.superAdminToken = await fixture.jwtService.signAsync(
      {
        sub: superAdmin.id,
        email: superAdmin.email,
        userCode: superAdmin.userCode,
        userType: 'SUPER_ADMIN',
        roles: ['SUPER_ADMIN'],
        sessionId: saSession.id,
      },
      { expiresIn: '1h' },
    );

    const saDept = await fixture.prisma.userDepartment.findFirst({
      where: { userId: superAdmin.id },
    });
    if (!saDept) {
      await fixture.prisma.userDepartment.create({
        data: {
          userId: superAdmin.id,
          departmentId: fixture.deptAId,
          isPrimary: true,
        },
      });
    }

    // 3. Setup Admin in Dept A
    const adminA = await fixture.createTestUser('ADM', 'EMPLOYEE', fixture.deptAId, 'ADMIN');
    fixture.adminDeptAId = adminA.user.id;
    fixture.adminDeptAToken = adminA.token;

    // Explicitly configure DEPARTMENT data scope for Admin A on tasks.view to test departmental isolation
    const tasksViewPerm = await fixture.prisma.permission.findUniqueOrThrow({
      where: { code: 'tasks.view' },
    });
    await fixture.prisma.userPermission.create({
      data: {
        userId: fixture.adminDeptAId,
        permissionId: tasksViewPerm.id,
        effect: PermissionEffect.ALLOW,
        dataScope: DataScope.DEPARTMENT,
      },
    });

    // 4. Setup Employee 1 in Dept A (Developer role - has tasks.create, tasks.view_own, tasks.view_history)
    const emp1 = await fixture.createTestUser('EMP1', 'EMPLOYEE', fixture.deptAId, 'DEVELOPER');
    fixture.emp1DeptAId = emp1.user.id;
    fixture.emp1DeptAToken = emp1.token;

    // 5. Setup Employee 2 in Dept A
    const emp2 = await fixture.createTestUser('EMP2', 'EMPLOYEE', fixture.deptAId, 'DEVELOPER');
    fixture.emp2DeptAId = emp2.user.id;
    fixture.emp2DeptAToken = emp2.token;

    // 6. Setup Employee 3 in Dept B (Sales role)
    const emp3 = await fixture.createTestUser('EMP3', 'EMPLOYEE', fixture.deptBId, 'SALES');
    fixture.emp3DeptBId = emp3.user.id;
    fixture.emp3DeptBToken = emp3.token;

    // 7. Setup Client User
    const clientU = await fixture.createTestUser('CLI', 'CLIENT', fixture.deptAId, 'SUPPORT');
    fixture.clientUserId = clientU.user.id;
    fixture.clientUserToken = clientU.token;
  });

  afterAll(async () => {
    // Clean up created tasks and related history
    if (fixture.createdTaskIds.length > 0) {
      await fixture.prisma.taskTagMapping.deleteMany({ where: { taskId: { in: fixture.createdTaskIds } } });
      await fixture.prisma.taskAssignmentHistory.deleteMany({ where: { taskId: { in: fixture.createdTaskIds } } });
      await fixture.prisma.taskStatusHistory.deleteMany({ where: { taskId: { in: fixture.createdTaskIds } } });
      await fixture.prisma.taskActivityLog.deleteMany({ where: { taskId: { in: fixture.createdTaskIds } } });
      await fixture.prisma.task.deleteMany({ where: { id: { in: fixture.createdTaskIds } } });
    }

    // Clean up created users
    if (fixture.createdUserIds.length > 0) {
      await fixture.prisma.userSession.deleteMany({ where: { userId: { in: fixture.createdUserIds } } });
      await fixture.prisma.userRole.deleteMany({ where: { userId: { in: fixture.createdUserIds } } });
      await fixture.prisma.userDepartment.deleteMany({ where: { userId: { in: fixture.createdUserIds } } });
      await fixture.prisma.userPermission.deleteMany({ where: { userId: { in: fixture.createdUserIds } } });
      await fixture.prisma.user.deleteMany({ where: { id: { in: fixture.createdUserIds } } });
    }

    await fixture.app.close();
  });
}
