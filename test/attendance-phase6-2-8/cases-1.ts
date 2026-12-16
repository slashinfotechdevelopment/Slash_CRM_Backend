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
  jest.setTimeout(60000);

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
      where: { userType: { code: 'SUPER_ADMIN' }, deletedAt: null },
    });
    if (!superAdmin) throw new Error('Super Admin not found');
    fixture.superAdminId = superAdmin.id;

    fixture.superAdminToken = (await createFixtureSession(fixture.prisma, fixture.jwtService, { sub: superAdmin.id, email: superAdmin.email, userCode: superAdmin.userCode, userType: 'SUPER_ADMIN', roles: ['SUPER_ADMIN'] }, '15m')).token;

    // 2. Main Employee (DEVELOPER role)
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

    // 3. Project Manager
    const pm = await fixture.prisma.user.findFirst({
      where: {
        userType: { code: 'EMPLOYEE' },
        userRoles: { some: { role: { code: 'PROJECT_MANAGER' } } },
        deletedAt: null,
      },
    });
    if (!pm) throw new Error('Project Manager not found');
    fixture.managerId = pm.id;

    // Ensure emp and PM share a department (DEVELOPMENT)
    const devDept = await fixture.prisma.department.findFirst({
      where: { code: 'DEVELOPMENT' },
    });
    if (devDept) {
      await fixture.prisma.userDepartment.upsert({
        where: { userId_departmentId: { userId: emp.id, departmentId: devDept.id } },
        create: { userId: emp.id, departmentId: devDept.id, isPrimary: true },
        update: {},
      });
      await fixture.prisma.userDepartment.upsert({
        where: { userId_departmentId: { userId: pm.id, departmentId: devDept.id } },
        create: { userId: pm.id, departmentId: devDept.id, isPrimary: true },
        update: {},
      });
    }

    fixture.managerToken = (await createFixtureSession(fixture.prisma, fixture.jwtService, { sub: pm.id, email: pm.email, userCode: pm.userCode, userType: 'EMPLOYEE', roles: ['PROJECT_MANAGER'] }, '15m')).token;

    // 4. HR User
    const hrRole = await fixture.prisma.role.findFirst({ where: { code: 'HR' } });
    let hrUser = await fixture.prisma.user.findFirst({
      where: {
        userRoles: { some: { roleId: hrRole?.id } },
        deletedAt: null,
      },
    });
    if (!hrUser) {
      const empType = await fixture.prisma.userType.findFirst({
        where: { code: 'EMPLOYEE' },
      });
      hrUser = await fixture.prisma.user.create({
        data: {
          email: `e2e_hr_628_${Date.now()}@slash.test`,
          name: 'E2E HR Manager 628',
          userCode: `HR_${Date.now().toString().slice(-4)}`,
          status: RecordStatus.ACTIVE,
          userTypeId: empType!.id,
          employeeProfile: {
            create: {
              designation: 'HR Manager',
              dateOfJoining: new Date(),
            },
          },
          userRoles: {
            create: { roleId: hrRole!.id },
          },
        },
      });
    }
    fixture.hrId = hrUser.id;

    fixture.hrToken = (await createFixtureSession(fixture.prisma, fixture.jwtService, { sub: fixture.hrId, email: hrUser.email, userCode: hrUser.userCode, userType: 'EMPLOYEE', roles: ['HR'] }, '15m')).token;

    // 5. Other Employee (in different department: SALES)
    const salesDept = await fixture.prisma.department.findFirst({
      where: { code: 'SALES' },
    });
    const otherEmp = await fixture.prisma.user.findFirst({
      where: {
        id: { notIn: [emp.id, pm.id, fixture.hrId] },
        userType: { code: 'EMPLOYEE' },
        deletedAt: null,
      },
      include: { employeeProfile: true },
    });
    if (!otherEmp || !otherEmp.employeeProfile) throw new Error('Other Employee not found');
    fixture.otherEmployeeId = otherEmp.id;

    if (salesDept) {
      await fixture.prisma.userDepartment.deleteMany({
        where: { userId: otherEmp.id },
      });
      await fixture.prisma.userDepartment.create({
        data: {
          userId: otherEmp.id,
          departmentId: salesDept.id,
          isPrimary: true,
        },
      });
    }

    fixture.otherEmployeeToken = (await createFixtureSession(fixture.prisma, fixture.jwtService, { sub: otherEmp.id, email: otherEmp.email, userCode: otherEmp.userCode, userType: 'EMPLOYEE', roles: ['SALES'] }, '15m')).token;

    // 6. Test Shift Definition & Active Assignment
    fixture.testShiftCode = 'SHIFT_STD_628';
    let standardShift = await fixture.prisma.shiftDefinition.findFirst({
      where: { code: fixture.testShiftCode },
    });
    if (!standardShift) {
      standardShift = await fixture.prisma.shiftDefinition.create({
        data: {
          code: fixture.testShiftCode,
          name: 'Standard E2E 628 Shift (09:00 - 18:00)',
          startTime: '09:00',
          endTime: '18:00',
          isOvernight: false,
          halfDayThresholdMinutes: 240,
          fullDayThresholdMinutes: 480,
          overtimeThresholdMinutes: 540,
          allowMultipleSessions: true,
          breakPolicySnapshot: JSON.stringify({
            paidAllowanceMinutes: 60,
            autoCloseGraceMinutes: 30,
            breakTypes: [
              { code: 'TEA', breakTypeId: 'TEA', id: 'TEA', name: 'Tea Break', maxDurationMinutes: 15, isPaid: true },
              { code: 'LUNCH', breakTypeId: 'LUNCH', id: 'LUNCH', name: 'Lunch Break', maxDurationMinutes: 45, isPaid: true },
            ],
          }),
        },
      });
    } else {
      await fixture.prisma.shiftDefinition.update({
        where: { id: standardShift.id },
        data: {
          breakPolicySnapshot: JSON.stringify({
            paidAllowanceMinutes: 60,
            autoCloseGraceMinutes: 30,
            breakTypes: [
              { code: 'TEA', breakTypeId: 'TEA', id: 'TEA', name: 'Tea Break', maxDurationMinutes: 15, isPaid: true },
              { code: 'LUNCH', breakTypeId: 'LUNCH', id: 'LUNCH', name: 'Lunch Break', maxDurationMinutes: 45, isPaid: true },
            ],
          }),
        },
      });
    }
    fixture.testShiftId = standardShift.id;
    fixture.createdShiftIds.push(fixture.testShiftId);

    // Ensure all shift assignments and definitions for employeeId have the updated break policy
    const existingAssigns = await fixture.prisma.employeeShiftAssignment.findMany({
      where: { userId: fixture.employeeId },
    });
    for (const a of existingAssigns) {
      await fixture.prisma.employeeShiftAssignment.update({
        where: { id: a.id },
        data: { shiftDefinitionId: fixture.testShiftId },
      });
      await fixture.prisma.shiftDefinition.update({
        where: { id: a.shiftDefinitionId },
        data: {
          breakPolicySnapshot: JSON.stringify({
            paidAllowanceMinutes: 60,
            autoCloseGraceMinutes: 30,
            breakTypes: [
              { code: 'TEA', breakTypeId: 'TEA', id: 'TEA', name: 'Tea Break', maxDurationMinutes: 15, isPaid: true },
              { code: 'LUNCH', breakTypeId: 'LUNCH', id: 'LUNCH', name: 'Lunch Break', maxDurationMinutes: 45, isPaid: true },
            ],
          }),
        },
      });
    }

    if (existingAssigns.length === 0) {
      const assign = await fixture.prisma.employeeShiftAssignment.create({
        data: {
          employeeProfileId: emp.employeeProfile.id,
          userId: fixture.employeeId,
          shiftDefinitionId: fixture.testShiftId,
          startDate: new Date('2026-01-01T00:00:00.000Z'),
          endDate: new Date('2026-12-31T23:59:59.999Z'),
        },
      });
      fixture.createdAssignmentIds.push(assign.id);
    }

    // Purge any stale test records from previous runs
    await fixture.purgeTestData();
  });
}
