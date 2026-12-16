import { createFixtureSession } from '../e2e/session-fixtures';
import { Test, TestingModule } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/database/prisma.service';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { TransformInterceptor } from '../../src/common/interceptors/transform.interceptor';
import { RecordStatus } from '../../src/generated/prisma/enums';
import { AttendanceCalculationService } from '../../src/modules/attendance/services/attendance-calculation.service';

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
    fixture.calcService = fixture.app.get(AttendanceCalculationService);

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

    // 3. Project Manager (has attendance.manage_shifts, DEPARTMENT scope, but lacks attendance.resolve_incident)
    let pm = await fixture.prisma.user.findFirst({
      where: {
        userType: { code: 'EMPLOYEE' },
        userRoles: { some: { role: { code: 'PROJECT_MANAGER' } } },
        deletedAt: null,
      },
    });
    if (!pm) {
      const empType = await fixture.prisma.userType.findUniqueOrThrow({ where: { code: 'EMPLOYEE' } });
      const pmRole = await fixture.prisma.role.findUniqueOrThrow({ where: { code: 'PROJECT_MANAGER' } });
      pm = await fixture.prisma.user.create({
        data: {
          userCode: 'PM_TEST_624',
          name: 'QA Test Project Manager',
          email: 'qa.pm.624@slashcrm.com',
          userTypeId: empType.id,
          userRoles: { create: { roleId: pmRole.id } },
        },
      });
      fixture.createdPmUserId = pm.id;
    }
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

    // 4. Test Shift Definition (9:00 to 18:00, 1h paid break allowance, 4h half-day, 8h full-day)
    let shift = await fixture.prisma.shiftDefinition.findUnique({
      where: { code: 'TEST_CALC_SHIFT_624' },
    });
    if (!shift) {
      shift = await fixture.prisma.shiftDefinition.create({
        data: {
          code: 'TEST_CALC_SHIFT_624',
          name: 'Deterministic Calculation Test Shift',
          startTime: '09:00',
          endTime: '18:00',
          isOvernight: false,
          gracePeriodMinutes: 15,
          halfDayThresholdMinutes: 240, // 4 hours = 14400s
          fullDayThresholdMinutes: 480, // 8 hours = 28800s
          overtimeThresholdMinutes: 540, // 9 hours = 32400s
          allowMultipleSessions: true,
          autoCloseGraceMinutes: 30,
          breakPolicySnapshot: JSON.stringify(fixture.defaultBreakPolicy),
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
    if (fixture.testShiftId) {
      await fixture.prisma.attendanceBreak.deleteMany({
        where: { attendanceRecord: { shiftDefinitionId: fixture.testShiftId } },
      });
      await fixture.prisma.attendanceSession.deleteMany({
        where: { attendanceRecord: { shiftDefinitionId: fixture.testShiftId } },
      });
      await fixture.prisma.attendanceRecord.deleteMany({
        where: { shiftDefinitionId: fixture.testShiftId },
      });
      await fixture.prisma.employeeShiftAssignment.deleteMany({
        where: { shiftDefinitionId: fixture.testShiftId },
      });
      await fixture.prisma.shiftDefinition.deleteMany({
        where: { code: 'TEST_CALC_SHIFT_624' },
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
    if (fixture.createdPmUserId) {
      await fixture.prisma.userSession.deleteMany({ where: { userId: fixture.createdPmUserId } });
      await fixture.prisma.userDepartment.deleteMany({ where: { userId: fixture.createdPmUserId } });
      await fixture.prisma.userRole.deleteMany({ where: { userId: fixture.createdPmUserId } });
      await fixture.prisma.user.delete({ where: { id: fixture.createdPmUserId } });
    }
    await fixture.app.close();
  });
}
