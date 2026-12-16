import { Test, TestingModule } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/database/prisma.service';
import { TransformInterceptor } from '../../src/common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { DataScope, PermissionEffect } from '../../src/generated/prisma/enums';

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
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    fixture.app.useGlobalInterceptors(new TransformInterceptor());
    fixture.app.useGlobalFilters(new HttpExceptionFilter());
    await fixture.app.init();

    fixture.prisma = fixture.app.get(PrismaService);
    fixture.jwtService = fixture.app.get(JwtService);

    // Setup Departments
    let deptA = await fixture.prisma.department.findUnique({ where: { code: 'RPT_DEPT_A' } });
    if (!deptA) {
      deptA = await fixture.prisma.department.create({
        data: { code: 'RPT_DEPT_A', name: 'Reports Department A' },
      });
    }
    fixture.deptAId = deptA.id;

    let deptB = await fixture.prisma.department.findUnique({ where: { code: 'RPT_DEPT_B' } });
    if (!deptB) {
      deptB = await fixture.prisma.department.create({
        data: { code: 'RPT_DEPT_B', name: 'Reports Department B' },
      });
    }
    fixture.deptBId = deptB.id;

    // Create Test Actors
    const sa = await fixture.createTestUser('SUPER_ADMIN', 'SUPER_ADMIN', fixture.deptAId, 'SUPER_ADMIN');
    fixture.superAdminId = sa.id;
    fixture.superAdminToken = sa.token;

    const adm = await fixture.createTestUser('ADMIN', 'EMPLOYEE', fixture.deptAId, 'ADMIN');
    fixture.adminId = adm.id;
    fixture.adminToken = adm.token;

    const mgrA = await fixture.createTestUser('MGR_A', 'EMPLOYEE', fixture.deptAId, 'PROJECT_MANAGER');
    fixture.managerDeptAId = mgrA.id;
    fixture.managerDeptAToken = mgrA.token;

    const mgrB = await fixture.createTestUser('MGR_B', 'EMPLOYEE', fixture.deptBId, 'PROJECT_MANAGER');
    fixture.managerDeptBId = mgrB.id;
    fixture.managerDeptBToken = mgrB.token;

    const e1 = await fixture.createTestUser('EMP_1', 'EMPLOYEE', fixture.deptAId, 'DEVELOPER');
    fixture.emp1DeptAId = e1.id;
    fixture.emp1DeptAToken = e1.token;

    const e2 = await fixture.createTestUser('EMP_2', 'EMPLOYEE', fixture.deptAId, 'DEVELOPER');
    fixture.emp2DeptAId = e2.id;
    fixture.emp2DeptAToken = e2.token;

    const cl = await fixture.createTestUser('CLIENT', 'CLIENT', fixture.deptAId);
    fixture.clientId = cl.id;
    fixture.clientToken = cl.token;

    // Grant report viewing permissions explicitly for Manager and Developer
    const permReportsView = await fixture.prisma.permission.findUnique({ where: { code: 'reports.view' } });
    if (permReportsView) {
      // Manager has DEPARTMENT scope on reports.view
      await fixture.prisma.userPermission.upsert({
        where: { userId_permissionId: { userId: fixture.managerDeptAId, permissionId: permReportsView.id } },
        update: { effect: PermissionEffect.ALLOW, dataScope: DataScope.DEPARTMENT },
        create: {
          userId: fixture.managerDeptAId,
          permissionId: permReportsView.id,
          effect: PermissionEffect.ALLOW,
          dataScope: DataScope.DEPARTMENT,
        },
      });
      await fixture.prisma.userPermission.upsert({
        where: { userId_permissionId: { userId: fixture.managerDeptBId, permissionId: permReportsView.id } },
        update: { effect: PermissionEffect.ALLOW, dataScope: DataScope.DEPARTMENT },
        create: {
          userId: fixture.managerDeptBId,
          permissionId: permReportsView.id,
          effect: PermissionEffect.ALLOW,
          dataScope: DataScope.DEPARTMENT,
        },
      });
      // Emp1 has OWN scope on reports.view
      await fixture.prisma.userPermission.upsert({
        where: { userId_permissionId: { userId: fixture.emp1DeptAId, permissionId: permReportsView.id } },
        update: { effect: PermissionEffect.ALLOW, dataScope: DataScope.OWN },
        create: {
          userId: fixture.emp1DeptAId,
          permissionId: permReportsView.id,
          effect: PermissionEffect.ALLOW,
          dataScope: DataScope.OWN,
        },
      });
    }

    const permTimeView = await fixture.prisma.permission.findUnique({ where: { code: 'tasks.time.view' } });
    if (permTimeView) {
      await fixture.prisma.userPermission.upsert({
        where: { userId_permissionId: { userId: fixture.managerDeptAId, permissionId: permTimeView.id } },
        update: { effect: PermissionEffect.ALLOW, dataScope: DataScope.DEPARTMENT },
        create: {
          userId: fixture.managerDeptAId,
          permissionId: permTimeView.id,
          effect: PermissionEffect.ALLOW,
          dataScope: DataScope.DEPARTMENT,
        },
      });
    }
  });

  afterAll(async () => {
    if (fixture.createdTaskIds.length > 0) {
      await fixture.prisma.taskComment.updateMany({
        where: { taskId: { in: fixture.createdTaskIds } },
        data: { parentId: null },
      });
      await fixture.prisma.taskComment.deleteMany({
        where: { taskId: { in: fixture.createdTaskIds } },
      });
      await fixture.prisma.mediaAttachment.deleteMany({
        where: { entityType: 'TASK', entityId: { in: fixture.createdTaskIds } },
      });
      await fixture.prisma.taskReview.deleteMany({
        where: { taskId: { in: fixture.createdTaskIds } },
      });
      await fixture.prisma.taskTimePause.deleteMany({
        where: { taskId: { in: fixture.createdTaskIds } },
      });
      await fixture.prisma.taskTimeEntry.deleteMany({
        where: { taskId: { in: fixture.createdTaskIds } },
      });
      await fixture.prisma.taskActivityLog.deleteMany({
        where: { taskId: { in: fixture.createdTaskIds } },
      });
      await fixture.prisma.taskStatusHistory.deleteMany({
        where: { taskId: { in: fixture.createdTaskIds } },
      });
      await fixture.prisma.taskAssignmentHistory.deleteMany({
        where: { taskId: { in: fixture.createdTaskIds } },
      });
      await fixture.prisma.taskTagMapping.deleteMany({
        where: { taskId: { in: fixture.createdTaskIds } },
      });
      await fixture.prisma.task.deleteMany({
        where: { id: { in: fixture.createdTaskIds } },
      });
    }

    if (fixture.createdUserIds.length > 0) {
      await fixture.prisma.userSession.deleteMany({
        where: { userId: { in: fixture.createdUserIds } },
      });
      await fixture.prisma.userDepartment.deleteMany({
        where: { userId: { in: fixture.createdUserIds } },
      });
      await fixture.prisma.userRole.deleteMany({
        where: { userId: { in: fixture.createdUserIds } },
      });
      await fixture.prisma.userPermission.deleteMany({
        where: { userId: { in: fixture.createdUserIds } },
      });
      await fixture.prisma.user.deleteMany({
        where: { id: { in: fixture.createdUserIds } },
      });
    }

    await fixture.app.close();
  });
}
