import { randomUUID } from 'node:crypto';
import { createFixtureSession, createTaskTestUser } from '../e2e/session-fixtures';
import { Test, TestingModule } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/database/prisma.service';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { TransformInterceptor } from '../../src/common/interceptors/transform.interceptor';

import type { Fixture } from './fixture';

export function registerSetup(fixture: Fixture) {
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

    const session = await createFixtureSession(fixture.prisma, fixture.jwtService, {
      sub: superAdmin.id, email: superAdmin.email, userCode: superAdmin.userCode, userType: 'SUPER_ADMIN',
    }, '15m');
    fixture.superAdminToken = session.token;
    fixture.sessionIds.push(session.session.id);

    const developer = await fixture.prisma.role.findUniqueOrThrow({
      where: { code: 'DEVELOPER' },
    });
    for (const kind of ['single', 'multi'] as const) {
      const person = await createTaskTestUser(
        fixture.prisma, fixture.jwtService, '623-' + kind, 'EMPLOYEE', undefined, developer.code,
      );
      fixture.createdUserIds.push(person.id);
      fixture.sessionIds.push(person.sessionId);
      await fixture.prisma.employeeProfile.create({ data: { userId: person.id } });
      if (kind === 'single') {
        fixture.employeeId = person.id;
        fixture.employeeToken = person.token;
      } else {
        fixture.otherEmployeeId = person.id;
        fixture.otherEmployeeToken = person.token;
      }
    }

    const suffix = randomUUID().slice(0, 12);
    // Create Test Shift Definitions
    // 1. Single session shift (allowMultipleSessions: false)
    const singleShift = await fixture.prisma.shiftDefinition.create({
      data: {
        code: 'SHIFT_623_SINGLE_' + suffix,
        name: 'Single Session Day Shift',
        startTime: '09:00',
        endTime: '18:00',
        isOvernight: false,
        halfDayThresholdMinutes: 240,
        fullDayThresholdMinutes: 480,
        overtimeThresholdMinutes: 540,
        allowMultipleSessions: false,
        breakPolicySnapshot: JSON.stringify({
          paidAllowanceMinutes: 60,
          breakTypes: [
            { code: 'LUNCH', maxDurationMinutes: 60, isPaid: true },
            { code: 'TEA', maxDurationMinutes: 15, isPaid: true },
          ],
        }),
      },
    });
    fixture.singleSessionShiftId = singleShift.id;

    // 2. Multi-session shift (allowMultipleSessions: true)
    const multiShift = await fixture.prisma.shiftDefinition.create({
      data: {
        code: 'SHIFT_623_MULTI_' + suffix,
        name: 'Multi Session Flexible Shift',
        startTime: '09:00',
        endTime: '18:00',
        isOvernight: false,
        halfDayThresholdMinutes: 240,
        fullDayThresholdMinutes: 480,
        overtimeThresholdMinutes: 540,
        allowMultipleSessions: true,
        breakPolicySnapshot: JSON.stringify({
          paidAllowanceMinutes: 60,
          breakTypes: [
            { code: 'LUNCH', maxDurationMinutes: 60, isPaid: true },
            { code: 'TEA', maxDurationMinutes: 15, isPaid: true },
          ],
        }),
      },
    });
    fixture.multiSessionShiftId = multiShift.id;

    // 3. Overnight shift
    const nightShift = await fixture.prisma.shiftDefinition.create({
      data: {
        code: 'SHIFT_623_NIGHT_' + suffix,
        name: 'Night Shift (10 PM - 6 AM)',
        startTime: '22:00',
        endTime: '06:00',
        isOvernight: true,
        halfDayThresholdMinutes: 240,
        fullDayThresholdMinutes: 480,
        overtimeThresholdMinutes: 540,
        allowMultipleSessions: false,
        breakPolicySnapshot: JSON.stringify({
          paidAllowanceMinutes: 45,
          breakTypes: [
            { code: 'NIGHT_MEAL', maxDurationMinutes: 45, isPaid: true },
          ],
        }),
      },
    });
    fixture.overnightShiftId = nightShift.id;

    // Assign single session shift to main employee
    const empProfile = await fixture.prisma.employeeProfile.findUnique({
      where: { userId: fixture.employeeId },
    });
    await fixture.prisma.employeeShiftAssignment.create({
      data: {
        employeeProfileId: empProfile!.id,
        userId: fixture.employeeId,
        shiftDefinitionId: fixture.singleSessionShiftId,
        startDate: fixture.todayDate,
        endDate: null,
      },
    });

    // Assign multi-session shift to second employee
    const otherProfile = await fixture.prisma.employeeProfile.findUnique({
      where: { userId: fixture.otherEmployeeId },
    });
    await fixture.prisma.employeeShiftAssignment.create({
      data: {
        employeeProfileId: otherProfile!.id,
        userId: fixture.otherEmployeeId,
        shiftDefinitionId: fixture.multiSessionShiftId,
        startDate: fixture.todayDate,
        endDate: null,
      },
    });
  });
}
