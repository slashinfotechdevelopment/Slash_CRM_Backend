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

    // 1. Get Super Admin
    const superAdmin = await fixture.prisma.user.findFirst({
      where: {
        userType: { code: 'SUPER_ADMIN' },
        deletedAt: null,
      },
    });

    if (!superAdmin) {
      throw new Error('Super Admin user not found in database.');
    }
    fixture.superAdminId = superAdmin.id;

    fixture.superAdminToken = (await createFixtureSession(fixture.prisma, fixture.jwtService, { sub: superAdmin.id, email: superAdmin.email, userCode: superAdmin.userCode, userType: 'SUPER_ADMIN', roles: ['SUPER_ADMIN'] }, '15m')).token;

    // 2. Find or create test Employee with DEVELOPER role
    let emp = await fixture.prisma.user.findFirst({
      where: {
        userType: { code: 'EMPLOYEE' },
        userRoles: { some: { role: { code: 'DEVELOPER' } } },
        deletedAt: null,
        status: RecordStatus.ACTIVE,
      },
      include: { employeeProfile: true },
    });

    if (!emp || !emp.employeeProfile) {
      throw new Error('Active employee with profile and DEVELOPER role not found.');
    }
    fixture.employeeId = emp.id;

    fixture.employeeToken = (await createFixtureSession(fixture.prisma, fixture.jwtService, { sub: emp.id, email: emp.email, userCode: emp.userCode, userType: 'EMPLOYEE', roles: ['DEVELOPER'] }, '15m')).token;

    // 3. Find or create second employee to test isolation / data scopes
    const empUserType = await fixture.prisma.userType.findUnique({
      where: { code: 'EMPLOYEE' },
    });
    const devRole = await fixture.prisma.role.findUnique({
      where: { code: 'DEVELOPER' },
    });

    let otherEmp = await fixture.prisma.user.findFirst({
      where: {
        id: { not: emp.id },
        userType: { code: 'EMPLOYEE' },
        deletedAt: null,
        status: RecordStatus.ACTIVE,
      },
      include: { employeeProfile: true },
    });

    if (!otherEmp || !otherEmp.employeeProfile) {
      const ts = Date.now();
      otherEmp = await fixture.prisma.user.create({
        data: {
          userCode: 'EMP_SEC_' + ts.toString().slice(-4),
          email: `e2e_other_${ts}@slash.test`,
          name: 'QA Test Employee',
          userTypeId: empUserType!.id,
          status: RecordStatus.ACTIVE,
          emailVerifiedAt: new Date(),
          employeeProfile: {
            create: {
              designation: 'QA Engineer',
            },
          },
          userRoles: {
            create: {
              roleId: devRole!.id,
            },
          },
        },
        include: { employeeProfile: true },
      });
      fixture.newlyCreatedOtherEmpId = otherEmp.id;
    }
    fixture.otherEmployeeId = otherEmp.id;

    fixture.otherEmployeeToken = (await createFixtureSession(fixture.prisma, fixture.jwtService, { sub: otherEmp.id, email: otherEmp.email, userCode: otherEmp.userCode, userType: 'EMPLOYEE', roles: ['DEVELOPER'] }, '15m')).token;

    // Clean up any pre-existing test shifts and assignments with test codes
    await fixture.prisma.employeeShiftAssignment.deleteMany({
      where: {
        OR: [
          { shiftDefinition: { code: { in: ['E2E_GEN_SHIFT', 'E2E_NIGHT_SHIFT', 'E2E_SEC_SHIFT'] } } },
          { userId: { in: [fixture.employeeId, fixture.otherEmployeeId] } },
        ],
      },
    });

    await fixture.prisma.shiftDefinition.deleteMany({
      where: {
        code: { in: ['E2E_GEN_SHIFT', 'E2E_NIGHT_SHIFT', 'E2E_SEC_SHIFT'] },
      },
    });
  });

  afterAll(async () => {
    // Cleanup created assignments and shift definitions
    if (fixture.prisma) {
      const userIdsToClean = [fixture.employeeId, fixture.otherEmployeeId].filter(Boolean) as string[];
      if (userIdsToClean.length > 0) {
        await fixture.prisma.employeeShiftAssignment.deleteMany({
          where: {
            userId: { in: userIdsToClean },
          },
        });
      }

      await fixture.prisma.shiftDefinition.deleteMany({
        where: {
          code: { in: ['E2E_GEN_SHIFT', 'E2E_NIGHT_SHIFT', 'E2E_SEC_SHIFT'] },
        },
      });

      if (fixture.newlyCreatedOtherEmpId) {
        await fixture.prisma.userSession.deleteMany({ where: { userId: fixture.newlyCreatedOtherEmpId } });
        await fixture.prisma.userRole.deleteMany({ where: { userId: fixture.newlyCreatedOtherEmpId } });
        await fixture.prisma.employeeProfile.deleteMany({ where: { userId: fixture.newlyCreatedOtherEmpId } });
        await fixture.prisma.user.deleteMany({ where: { id: fixture.newlyCreatedOtherEmpId } });
      }
    }

    if (fixture.app) {
      await fixture.app.close();
    }
  });
}
