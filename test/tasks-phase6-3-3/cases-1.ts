import { Test, TestingModule } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/database/prisma.service';
import { TransformInterceptor } from '../../src/common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { DataScope, PermissionEffect, TaskStatus } from '../../src/generated/prisma/enums';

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

    // 1. Departments
    const deptA = await fixture.prisma.department.upsert({
      where: { code: 'E2E_TIMER_DEPT_A' },
      update: {},
      create: { code: 'E2E_TIMER_DEPT_A', name: 'Timer Dept A' },
    });
    fixture.deptAId = deptA.id;

    const deptB = await fixture.prisma.department.upsert({
      where: { code: 'E2E_TIMER_DEPT_B' },
      update: {},
      create: { code: 'E2E_TIMER_DEPT_B', name: 'Timer Dept B' },
    });
    fixture.deptBId = deptB.id;

    // 2. Users
    const sa = await fixture.createTestUser('SA', 'SUPER_ADMIN', fixture.deptAId, 'SUPER_ADMIN');
    fixture.superAdminId = sa.user.id;
    fixture.superAdminToken = sa.token;

    const adm = await fixture.createTestUser('ADMIN_A', 'EMPLOYEE', fixture.deptAId, 'ADMIN');
    fixture.adminDeptAId = adm.user.id;
    fixture.adminDeptAToken = adm.token;

    const emp1 = await fixture.createTestUser('EMP1_A', 'EMPLOYEE', fixture.deptAId, 'DEVELOPER');
    fixture.emp1DeptAId = emp1.user.id;
    fixture.emp1DeptAToken = emp1.token;
    fixture.emp1SessionId = emp1.session.id;

    const emp2 = await fixture.createTestUser('EMP2_A', 'EMPLOYEE', fixture.deptAId, 'DEVELOPER');
    fixture.emp2DeptAId = emp2.user.id;
    fixture.emp2DeptAToken = emp2.token;

    const emp3 = await fixture.createTestUser('EMP3_B', 'EMPLOYEE', fixture.deptBId, 'DEVELOPER');
    fixture.emp3DeptBId = emp3.user.id;
    fixture.emp3DeptBToken = emp3.token;

    const cli = await fixture.createTestUser('CLI', 'CLIENT', fixture.deptAId, 'SUPPORT');
    fixture.clientId = cli.user.id;
    fixture.clientToken = cli.token;

    // 3. Tasks
    const tA = await fixture.createTestTaskDirect({
      title: 'Task Alpha - Timer Spec',
      createdById: fixture.emp1DeptAId,
      assigneeId: fixture.emp1DeptAId,
      departmentId: fixture.deptAId,
      status: TaskStatus.TODO,
    });
    fixture.taskAId = tA.id;

    const tB = await fixture.createTestTaskDirect({
      title: 'Task Beta - Timer Spec',
      createdById: fixture.emp1DeptAId,
      assigneeId: fixture.emp1DeptAId,
      departmentId: fixture.deptAId,
      status: TaskStatus.TODO,
    });
    fixture.taskBId = tB.id;

    const tDeptB = await fixture.createTestTaskDirect({
      title: 'Task Dept B - Isolation',
      createdById: fixture.emp3DeptBId,
      assigneeId: fixture.emp3DeptBId,
      departmentId: fixture.deptBId,
      status: TaskStatus.TODO,
    });
    fixture.taskDeptBId = tDeptB.id;

    // Explicitly configure DEPARTMENT data scope for Admin A on tasks.view, tasks.time.view, tasks.time.view_summary
    const tasksViewPerm = await fixture.prisma.permission.findUniqueOrThrow({
      where: { code: 'tasks.view' },
    });
    const tasksTimeViewPerm = await fixture.prisma.permission.findUniqueOrThrow({
      where: { code: 'tasks.time.view' },
    });
    const tasksTimeSummaryPerm = await fixture.prisma.permission.findUniqueOrThrow({
      where: { code: 'tasks.time.view_summary' },
    });

    await fixture.prisma.userPermission.createMany({
      data: [
        {
          userId: fixture.adminDeptAId,
          permissionId: tasksViewPerm.id,
          effect: PermissionEffect.ALLOW,
          dataScope: DataScope.DEPARTMENT,
        },
        {
          userId: fixture.adminDeptAId,
          permissionId: tasksTimeViewPerm.id,
          effect: PermissionEffect.ALLOW,
          dataScope: DataScope.DEPARTMENT,
        },
        {
          userId: fixture.adminDeptAId,
          permissionId: tasksTimeSummaryPerm.id,
          effect: PermissionEffect.ALLOW,
          dataScope: DataScope.DEPARTMENT,
        },
        {
          userId: fixture.emp2DeptAId,
          permissionId: tasksViewPerm.id,
          effect: PermissionEffect.ALLOW,
          dataScope: DataScope.DEPARTMENT,
        },
      ],
    });
  });

  afterAll(async () => {
    // Cleanup created records
    try {
      if (fixture.prisma) {
        await fixture.prisma.userPermission.deleteMany({
          where: { userId: { in: fixture.createdUserIds } },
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
        await fixture.prisma.taskTagMapping.deleteMany({
          where: { taskId: { in: fixture.createdTaskIds } },
        });
        await fixture.prisma.taskAssignmentHistory.deleteMany({
          where: { taskId: { in: fixture.createdTaskIds } },
        });
        await fixture.prisma.task.deleteMany({
          where: { id: { in: fixture.createdTaskIds } },
        });
        await fixture.prisma.userSession.deleteMany({
          where: { userId: { in: fixture.createdUserIds } },
        });
        await fixture.prisma.userRole.deleteMany({
          where: { userId: { in: fixture.createdUserIds } },
        });
        await fixture.prisma.userDepartment.deleteMany({
          where: { userId: { in: fixture.createdUserIds } },
        });
        await fixture.prisma.user.deleteMany({
          where: { id: { in: fixture.createdUserIds } },
        });
      }
    } catch (e) {
      console.error('Cleanup error:', e);
    }
    if (fixture.app) {
      await fixture.app.close();
    }
  });
}
