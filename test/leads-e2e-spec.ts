import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { createFixtureSession } from './e2e/session-fixtures';
import { registerCrud } from './lead-regression/crud';
import { registerScope } from './lead-regression/scope';
import { registerActivities } from './lead-regression/activities';
import { registerSources } from './lead-regression/sources';
import { registerPipeline } from './lead-regression/pipeline';
import type { LeadRegressionContext } from './lead-regression/context';

describe('Lead Management Subsystem E2E Tests (Phases 7.1 - 7.4)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;

  let superAdminToken: string;
  let adminToken: string;
  let salesToken: string;
  let clientToken: string;

  let superAdminUserId: string;
  let salesUserId: string;
  let adminUserId: string;
  const createdLeadIds: string[] = [];
  const createdSessionIds: string[] = [];

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: false },
      }),
    );
    app.useGlobalInterceptors(new TransformInterceptor());
    app.useGlobalFilters(new HttpExceptionFilter());

    await app.init();

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);

    async function generateToken(userCode: string) {
      const user = await prisma.user.findFirstOrThrow({
        where: { userCode },
        include: { userType: true, userRoles: { include: { role: true } } },
      });

      if (!user.userType && !user.authenticationRetiredAt) {
        throw new Error('Fixture user has no active or retired identity type.');
      }

      const { session, token } = await createFixtureSession(prisma, jwtService, {
        sub: user.id,
        email: user.email,
        userCode: user.userCode,
        userType: user.userType?.code ?? 'CLIENT',
        roles: user.userRoles.map(row => row.role.code),
      });
      createdSessionIds.push(session.id);
      return { token, user };
    }

    const sa = await generateToken('SA001');
    superAdminToken = sa.token;
    superAdminUserId = sa.user.id;

    const adm = await generateToken('A001');
    adminToken = adm.token;
    adminUserId = adm.user.id;

    const sls = await generateToken('EMP040'); // Sales Executive
    salesToken = sls.token;
    salesUserId = sls.user.id;

    const cli = await generateToken('CLI001'); // Retired CLIENT fixture
    clientToken = cli.token;
  });

  afterAll(async () => {
    // Clean up created test leads and related activities/follow-ups
    if (createdLeadIds.length > 0) {
      await prisma.leadActivity.deleteMany({
        where: { leadId: { in: createdLeadIds } },
      });
      await prisma.leadFollowUp.deleteMany({
        where: { leadId: { in: createdLeadIds } },
      });
      await prisma.lead.deleteMany({
        where: { id: { in: createdLeadIds } },
      });
    }

    if (createdSessionIds.length > 0) {
      await prisma.userSession.deleteMany({
        where: { id: { in: createdSessionIds } },
      });
    }

    await app.close();
  });

  const context = (): LeadRegressionContext => ({
    app, prisma, adminToken, superAdminToken, salesToken, clientToken,
    adminUserId, salesUserId, superAdminUserId, createdLeadIds,
  });
  registerCrud(context);
  registerScope(context);
  registerActivities(context);
  registerSources(context);
  registerPipeline(context);
});

