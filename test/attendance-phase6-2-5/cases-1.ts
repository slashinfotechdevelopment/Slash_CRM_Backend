import { createFixtureSession } from '../e2e/session-fixtures';
import { Test, TestingModule } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/database/prisma.service';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { TransformInterceptor } from '../../src/common/interceptors/transform.interceptor';
import { RecordStatus } from '../../src/generated/prisma/enums';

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

    // 1. Super Admin
    const superAdmin = await fixture.prisma.user.findFirst({
      where: {
        userType: { code: 'SUPER_ADMIN' },
        deletedAt: null,
      },
    });
    if (!superAdmin) throw new Error('Super Admin not found');
    fixture.superAdminId = superAdmin.id;

    fixture.superAdminToken = (await createFixtureSession(fixture.prisma, fixture.jwtService, { sub: superAdmin.id, email: superAdmin.email, userCode: superAdmin.userCode, userType: 'SUPER_ADMIN', roles: ['SUPER_ADMIN'] }, '15m')).token;

    // 2. Main Test Employee (DEVELOPER role, OWN scope)
    const emp = await fixture.prisma.user.findFirst({
      where: {
        userType: { code: 'EMPLOYEE' },
        userRoles: { some: { role: { code: 'DEVELOPER' } } },
        deletedAt: null,
        status: RecordStatus.ACTIVE,
      },
      include: { employeeProfile: true },
    });
    if (!emp || !emp.employeeProfile) throw new Error('Employee not found');
    fixture.employeeId = emp.id;

    fixture.employeeToken = (await createFixtureSession(fixture.prisma, fixture.jwtService, { sub: emp.id, email: emp.email, userCode: emp.userCode, userType: 'EMPLOYEE', roles: ['DEVELOPER'] }, '15m')).token;

    // 3. Project Manager (has attendance.approve_overtime and attendance.approve_wfh, DEPARTMENT scope)
    const pm = await fixture.prisma.user.findFirst({
      where: {
        userType: { code: 'EMPLOYEE' },
        userRoles: { some: { role: { code: 'PROJECT_MANAGER' } } },
        deletedAt: null,
      },
    });
    if (!pm) throw new Error('Project Manager not found');
    fixture.managerId = pm.id;

    // Ensure emp and PM share a department for DEPARTMENT data scope access
    const dept = await fixture.prisma.department.findFirst();
    if (dept) {
      await fixture.prisma.userDepartment.upsert({
        where: { userId_departmentId: { userId: emp.id, departmentId: dept.id } },
        create: { userId: emp.id, departmentId: dept.id, isPrimary: true },
        update: {},
      });
      await fixture.prisma.userDepartment.upsert({
        where: { userId_departmentId: { userId: pm.id, departmentId: dept.id } },
        create: { userId: pm.id, departmentId: dept.id, isPrimary: true },
        update: {},
      });
    }

    fixture.managerToken = (await createFixtureSession(fixture.prisma, fixture.jwtService, { sub: pm.id, email: pm.email, userCode: pm.userCode, userType: 'EMPLOYEE', roles: ['PROJECT_MANAGER'] }, '15m')).token;

    // 4. Second Employee (in different department or isolated)
    let otherEmp = await fixture.prisma.user.findFirst({
      where: {
        id: { notIn: [emp.id, pm.id, superAdmin.id] },
        userType: { code: 'EMPLOYEE' },
        deletedAt: null,
      },
    });
    if (!otherEmp) {
      const empType = await fixture.prisma.userType.findUniqueOrThrow({ where: { code: 'EMPLOYEE' } });
      const devRole = await fixture.prisma.role.findUniqueOrThrow({ where: { code: 'DEVELOPER' } });
      otherEmp = await fixture.prisma.user.create({
        data: {
          userCode: 'OTHER_EMP_625',
          name: 'QA Other Employee',
          email: 'qa.other.625@slashcrm.com',
          userTypeId: empType.id,
          userRoles: { create: { roleId: devRole.id } },
        },
      });
      fixture.createdOtherUserId = otherEmp.id;
    }
    fixture.otherEmployeeId = otherEmp.id;

    // Ensure otherEmp is assigned to a distinct department for DEPARTMENT data scope testing
    const otherDept = await fixture.prisma.department.findFirst({
      where: { id: { not: dept?.id } },
    });
    if (dept) {
      await fixture.prisma.userDepartment.deleteMany({
        where: { userId: otherEmp.id, departmentId: dept.id },
      });
    }
    if (otherDept) {
      await fixture.prisma.userDepartment.upsert({
        where: {
          userId_departmentId: {
            userId: otherEmp.id,
            departmentId: otherDept.id,
          },
        },
        create: {
          userId: otherEmp.id,
          departmentId: otherDept.id,
          isPrimary: true,
        },
        update: {},
      });
    }

    fixture.otherEmployeeToken = (await createFixtureSession(fixture.prisma, fixture.jwtService, { sub: otherEmp.id, email: otherEmp.email, userCode: otherEmp.userCode, userType: 'EMPLOYEE', roles: ['DEVELOPER'] }, '15m')).token;

    // 5. Test Shift Definition
    let shift = await fixture.prisma.shiftDefinition.findUnique({
      where: { code: 'TEST_SHIFT_625' },
    });
    if (!shift) {
      shift = await fixture.prisma.shiftDefinition.create({
        data: {
          code: 'TEST_SHIFT_625',
          name: 'Phase 6.2.5 Test Shift',
          startTime: '09:00',
          endTime: '18:00',
          isOvernight: false,
          gracePeriodMinutes: 15,
          halfDayThresholdMinutes: 240,
          fullDayThresholdMinutes: 480,
          overtimeThresholdMinutes: 540,
          allowMultipleSessions: true,
          autoCloseGraceMinutes: 30,
          breakPolicySnapshot: JSON.stringify({
            paidAllowanceMinutes: 60,
            breakTypes: [
              { code: 'TEA', name: 'Tea Break', maxDurationMinutes: 15, isPaid: true },
            ],
          }),
        },
      });
    }
    fixture.testShiftId = shift.id;
  });

  afterAll(async () => {
    // Clean up created records and test entities
    if (fixture.createdOvertimeIds.length > 0) {
      await fixture.prisma.attendanceOvertimeRequest.deleteMany({
        where: { id: { in: fixture.createdOvertimeIds } },
      });
    }
    if (fixture.createdWfhIds.length > 0) {
      await fixture.prisma.attendanceWfhRequest.deleteMany({
        where: { id: { in: fixture.createdWfhIds } },
      });
    }
    if (fixture.createdRecordIds.length > 0) {
      await fixture.prisma.attendanceBreak.deleteMany({
        where: { attendanceRecordId: { in: fixture.createdRecordIds } },
      });
      await fixture.prisma.attendanceSession.deleteMany({
        where: { attendanceRecordId: { in: fixture.createdRecordIds } },
      });
      await fixture.prisma.attendanceRecord.deleteMany({
        where: { id: { in: fixture.createdRecordIds } },
      });
    }
    if (fixture.testShiftId) {
      await fixture.prisma.shiftDefinition.deleteMany({
        where: { code: 'TEST_SHIFT_625' },
      });
    }
    if (fixture.createdOtherUserId) {
      await fixture.prisma.userSession.deleteMany({ where: { userId: fixture.createdOtherUserId } });
      await fixture.prisma.userRole.deleteMany({ where: { userId: fixture.createdOtherUserId } });
      await fixture.prisma.user.delete({ where: { id: fixture.createdOtherUserId } });
    }
    await fixture.app.close();
  });
}
