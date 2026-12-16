import { ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as fs from 'fs';
import { AppModule } from '../../src/app.module';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { TransformInterceptor } from '../../src/common/interceptors/transform.interceptor';
import { PrismaService } from '../../src/database/prisma.service';
import { TasksStorageReconciliationService } from '../../src/modules/tasks/storage/services/tasks-storage-reconciliation.service';

import type { Fixture } from './fixture';

export function registerCases1(fixture: Fixture) {
  beforeAll(async () => {
    if (!fs.existsSync(fixture.tmpFixturesDir)) {
      fs.mkdirSync(fixture.tmpFixturesDir, { recursive: true });
    }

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
    fixture.reconciliationService = fixture.app.get(TasksStorageReconciliationService);

    const deptA = await fixture.prisma.department.findFirstOrThrow({ where: { code: 'DEVELOPMENT' } });
    const deptB = await fixture.prisma.department.findFirstOrThrow({ where: { code: 'HR' } });
    fixture.deptAId = deptA.id;
    fixture.deptBId = deptB.id;

    // Super Admin
    const sa = await fixture.createTestUser('SA_ST', 'SUPER_ADMIN', fixture.deptAId, 'SUPER_ADMIN');
    fixture.superAdminId = sa.user.id;
    fixture.superAdminToken = sa.token;

    // Manager Dept A
    const mgrA = await fixture.createTestUser('MGR_A', 'EMPLOYEE', fixture.deptAId, 'PROJECT_MANAGER');
    fixture.managerDeptAId = mgrA.user.id;
    fixture.managerDeptAToken = mgrA.token;

    // Manager Dept B
    const mgrB = await fixture.createTestUser('MGR_B', 'EMPLOYEE', fixture.deptBId, 'PROJECT_MANAGER');
    fixture.managerDeptBId = mgrB.user.id;
    fixture.managerDeptBToken = mgrB.token;

    // Employee Dept A
    const emp1 = await fixture.createTestUser('EMP1_A', 'EMPLOYEE', fixture.deptAId, 'DEVELOPER');
    fixture.emp1DeptAId = emp1.user.id;
    fixture.emp1DeptAToken = emp1.token;

    // Client user
    const client = await fixture.createTestUser('CLI_ST', 'CLIENT', fixture.deptAId);
    fixture.clientUserId = client.user.id;
    fixture.clientToken = client.token;

    // Create primary test task in Dept A
    const taskA = await fixture.createTestTaskDirect({
      title: 'Phase 6.3.6 Attachment Storage Test Task',
      createdById: fixture.emp1DeptAId,
      assigneeId: fixture.emp1DeptAId,
      departmentId: fixture.deptAId,
    });
    fixture.testTaskId = taskA.id;

    // Create task in Dept B for cross-scope checks
    const taskB = await fixture.createTestTaskDirect({
      title: 'Dept B Isolated Task',
      createdById: fixture.managerDeptBId,
      assigneeId: fixture.managerDeptBId,
      departmentId: fixture.deptBId,
    });
    fixture.testTaskDeptBId = taskB.id;
  });

  afterAll(async () => {
    // Clean up created tasks and media
    for (const taskId of fixture.createdTaskIds) {
      await fixture.prisma.mediaAttachment.deleteMany({ where: { entityId: taskId } }).catch(() => {});
      await fixture.prisma.taskActivityLog.deleteMany({ where: { taskId } }).catch(() => {});
      await fixture.prisma.task.deleteMany({ where: { id: taskId } }).catch(() => {});
    }

    for (const mediaId of fixture.createdMediaIds) {
      await fixture.prisma.media.deleteMany({ where: { id: mediaId } }).catch(() => {});
    }

    for (const userId of fixture.createdUserIds) {
      await fixture.prisma.userDepartment.deleteMany({ where: { userId } }).catch(() => {});
      await fixture.prisma.userRole.deleteMany({ where: { userId } }).catch(() => {});
      await fixture.prisma.userSession.deleteMany({ where: { userId } }).catch(() => {});
      await fixture.prisma.user.deleteMany({ where: { id: userId } }).catch(() => {});
    }

    if (fs.existsSync(fixture.tmpFixturesDir)) {
      await fs.promises.rm(fixture.tmpFixturesDir, { recursive: true, force: true }).catch(() => {});
    }

    await fixture.app.close();
  });
}
