import { Test, TestingModule } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/database/prisma.service';
import { TransformInterceptor } from '../../src/common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';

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

    // Fetch existing default departments
    const deptA = await fixture.prisma.department.findFirstOrThrow({ where: { code: 'DEVELOPMENT' } });
    const deptB = await fixture.prisma.department.findFirstOrThrow({ where: { code: 'HR' } });
    fixture.deptAId = deptA.id;
    fixture.deptBId = deptB.id;

    // 1. Super Admin
    const sa = await fixture.createTestUser('SA_WF', 'SUPER_ADMIN', fixture.deptAId, 'SUPER_ADMIN');
    fixture.superAdminId = sa.user.id;
    fixture.superAdminToken = sa.token;

    // 2. Manager Dept A (PROJECT_MANAGER has tasks.submit, tasks.review, tasks.approve, tasks.comment, tasks.attachment)
    const mgrA = await fixture.createTestUser('MGR_A', 'EMPLOYEE', fixture.deptAId, 'PROJECT_MANAGER');
    fixture.managerDeptAId = mgrA.user.id;
    fixture.managerDeptAToken = mgrA.token;

    // 3. Manager Dept B
    const mgrB = await fixture.createTestUser('MGR_B', 'EMPLOYEE', fixture.deptBId, 'PROJECT_MANAGER');
    fixture.managerDeptBId = mgrB.user.id;
    fixture.managerDeptBToken = mgrB.token;

    // 4. Employee 1 Dept A (DEVELOPER role)
    const emp1 = await fixture.createTestUser('EMP1_A', 'EMPLOYEE', fixture.deptAId, 'DEVELOPER');
    fixture.emp1DeptAId = emp1.user.id;
    fixture.emp1SessionId = emp1.session.id;
    fixture.emp1DeptAToken = emp1.token;

    // 5. Employee 2 Dept A
    const emp2 = await fixture.createTestUser('EMP2_A', 'EMPLOYEE', fixture.deptAId, 'DEVELOPER');
    fixture.emp2DeptAId = emp2.user.id;
    fixture.emp2DeptAToken = emp2.token;

    // 6. Client User
    const client = await fixture.createTestUser('CLI_WF', 'CLIENT', fixture.deptAId);
    fixture.clientId = client.user.id;
    fixture.clientToken = client.token;
  });

  afterAll(async () => {
    // Delete in reverse dependency order
    if (fixture.createdTaskIds.length > 0) {
      await fixture.prisma.mediaAttachment.deleteMany({
        where: { entityType: 'TASK', entityId: { in: fixture.createdTaskIds } },
      });
      await fixture.prisma.taskComment.updateMany({
        where: { taskId: { in: fixture.createdTaskIds } },
        data: { parentId: null },
      });
      await fixture.prisma.taskComment.deleteMany({
        where: { taskId: { in: fixture.createdTaskIds } },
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
      await fixture.prisma.taskAssignmentHistory.deleteMany({
        where: { taskId: { in: fixture.createdTaskIds } },
      });
      await fixture.prisma.taskStatusHistory.deleteMany({
        where: { taskId: { in: fixture.createdTaskIds } },
      });
      await fixture.prisma.taskActivityLog.deleteMany({
        where: { taskId: { in: fixture.createdTaskIds } },
      });
      await fixture.prisma.taskTagMapping.deleteMany({
        where: { taskId: { in: fixture.createdTaskIds } },
      });
      await fixture.prisma.task.deleteMany({
        where: { id: { in: fixture.createdTaskIds } },
      });
    }

    if (fixture.createdMediaIds.length > 0) {
      await fixture.prisma.media.deleteMany({
        where: { id: { in: fixture.createdMediaIds } },
      });
    }

    if (fixture.createdUserIds.length > 0) {
      await fixture.prisma.userSession.deleteMany({
        where: { userId: { in: fixture.createdUserIds } },
      });
      await fixture.prisma.employeeProfile.deleteMany({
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
