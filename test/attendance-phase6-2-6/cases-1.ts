import { createFixtureSession } from '../e2e/session-fixtures';
import { Test, TestingModule } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/database/prisma.service';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { TransformInterceptor } from '../../src/common/interceptors/transform.interceptor';
import { RecordStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';

import type { Fixture } from './fixture';

export function registerCases1(fixture: Fixture) {
  jest.setTimeout(30000);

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

    // 3. Project Manager (has attendance.review_correction and attendance.approve_correction, DEPARTMENT scope)
    const pm = await fixture.prisma.user.findFirst({
      where: {
        userType: { code: 'EMPLOYEE' },
        userRoles: { some: { role: { code: 'PROJECT_MANAGER' } } },
        deletedAt: null,
      },
    });
    if (!pm) throw new Error('Project Manager not found');
    fixture.managerId = pm.id;

    // Ensure emp and PM share a department (DEVELOPMENT) for DEPARTMENT data scope access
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

    // 4. Second Employee (in different department for scope isolation tests)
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
          userCode: 'OTHER_EMP_626',
          name: 'QA Other Employee 626',
          email: 'qa.other.626@slashcrm.com',
          userTypeId: empType.id,
          userRoles: { create: { roleId: devRole.id } },
        },
      });
      fixture.createdOtherUserId = otherEmp.id;
    }
    fixture.otherEmployeeId = otherEmp.id;

    // Ensure otherEmp is assigned to a distinct department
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
      where: { code: 'TEST_SHIFT_626' },
    });
    if (!shift) {
      shift = await fixture.prisma.shiftDefinition.create({
        data: {
          code: 'TEST_SHIFT_626',
          name: 'Phase 6.2.6 Test Shift',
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
            autoCloseGraceMinutes: 30,
            breakTypes: [],
          }),
        },
      });
    }
    fixture.testShiftId = shift.id;

    // Assign shift to main employee
    await fixture.prisma.employeeShiftAssignment.upsert({
      where: { id: 'shift_assign_emp_626' },
      create: {
        id: 'shift_assign_emp_626',
        employeeProfileId: emp.employeeProfile.id,
        userId: emp.id,
        shiftDefinitionId: shift.id,
        startDate: parseDateOnly('2026-01-01'),
      },
      update: {
        shiftDefinitionId: shift.id,
      },
    });

    // Ensure PM and OtherEmp also have employee profiles and shift assignments
    let pmProfile = await fixture.prisma.employeeProfile.findFirst({ where: { userId: pm.id } });
    if (!pmProfile) {
      pmProfile = await fixture.prisma.employeeProfile.create({
        data: {
          userId: pm.id,
          jobTitle: 'Project Manager',
          dateOfJoining: new Date('2025-01-01'),
          workLocation: 'OFFICE',
        },
      });
    }
    await fixture.prisma.employeeShiftAssignment.upsert({
      where: { id: 'shift_assign_pm_626' },
      create: {
        id: 'shift_assign_pm_626',
        employeeProfileId: pmProfile.id,
        userId: pm.id,
        shiftDefinitionId: shift.id,
        startDate: parseDateOnly('2026-01-01'),
      },
      update: {
        shiftDefinitionId: shift.id,
      },
    });

    let otherProfile = await fixture.prisma.employeeProfile.findFirst({ where: { userId: otherEmp.id } });
    if (!otherProfile) {
      otherProfile = await fixture.prisma.employeeProfile.create({
        data: {
          userId: otherEmp.id,
          jobTitle: 'Developer',
          dateOfJoining: new Date('2025-01-01'),
          workLocation: 'OFFICE',
        },
      });
    }
    await fixture.prisma.employeeShiftAssignment.upsert({
      where: { id: 'shift_assign_other_626' },
      create: {
        id: 'shift_assign_other_626',
        employeeProfileId: otherProfile.id,
        userId: otherEmp.id,
        shiftDefinitionId: shift.id,
        startDate: parseDateOnly('2026-01-01'),
      },
      update: {
        shiftDefinitionId: shift.id,
      },
    });
  });
}
