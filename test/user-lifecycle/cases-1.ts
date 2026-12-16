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
  jest.setTimeout(20000);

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

    // Find primary Super Admin in database
    const superAdmin = await fixture.prisma.user.findFirst({
      where: {
        userType: { code: 'SUPER_ADMIN' },
        deletedAt: null,
      },
    });

    if (!superAdmin) {
      throw new Error('Super Admin not found in database.');
    }

    fixture.superAdminId = superAdmin.id;

    // Ensure email is verified and status is ACTIVE
    await fixture.prisma.user.update({
      where: { id: superAdmin.id },
      data: {
        status: RecordStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });

    const jwtService = fixture.app.get(JwtService);
    fixture.superAdminToken = (await createFixtureSession(fixture.prisma, jwtService, { sub: superAdmin.id, email: superAdmin.email, userCode: superAdmin.userCode, userType: 'SUPER_ADMIN', roles: ['SUPER_ADMIN'] }, '15m')).token;
  });

  afterAll(async () => {
    // Clean up created employee if any
    if (fixture.createdEmployeeId) {
      await fixture.prisma.userSession.deleteMany({ where: { userId: fixture.createdEmployeeId } });
      await fixture.prisma.userRole.deleteMany({ where: { userId: fixture.createdEmployeeId } });
      await fixture.prisma.userDepartment.deleteMany({ where: { userId: fixture.createdEmployeeId } });
      await fixture.prisma.userPermission.deleteMany({ where: { userId: fixture.createdEmployeeId } });
      await fixture.prisma.employeeProfile.deleteMany({ where: { userId: fixture.createdEmployeeId } });
      await fixture.prisma.user.deleteMany({ where: { id: fixture.createdEmployeeId } });
    }
    await fixture.app.close();
  });
}
