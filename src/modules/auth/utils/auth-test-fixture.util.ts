import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuthSignInService } from '../services/auth-sign-in.service';
import { AuthSessionService } from '../services/auth-session.service';
import { AuthProfileService } from '../services/auth-profile.service';
import { OtpService } from '../services/otp.service';
import { OtpDispatchService } from '../services/otp-dispatch.service';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { UserCodeService } from '../../../common/services/user-code.service';
import { TaskTimerAutoPauseService } from '../../tasks/services/task-timer-auto-pause.service';

export async function createAuthServiceFixture() {
  let prisma: any;
  let otpService: any;
  let jwtService: any;
  let userCodeService: any;
  let auditService: any;
  let taskTimerAutoPauseService: any;

  prisma = {
    user: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    userType: {
      findUnique: jest.fn(),
    },
    role: {
      findUnique: jest.fn(),
    },
    userRole: {
      create: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    userPermission: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    permission: {
      findMany: jest.fn().mockResolvedValue([{ code: 'dashboard.view' }]),
    },
    userSession: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    $queryRaw: jest.fn().mockResolvedValue([{ id: 'ut-sa' }]),
    $transaction: jest.fn().mockImplementation(async (callback) => {
      return callback(prisma);
    }),
  };

  otpService = {
    requestOtp: jest.fn().mockResolvedValue({ cooldownSecondsRemaining: 60 }),
    verifyOtp: jest.fn().mockResolvedValue({ verified: true }),
  };
  const dispatch = { enqueue: jest.fn().mockResolvedValue(undefined) };

  jwtService = {
    signAsync: jest.fn().mockResolvedValue('mock-jwt-token'),
    verifyAsync: jest.fn(),
  };

  userCodeService = {
    generateNextCode: jest.fn().mockResolvedValue('SA001'),
  };

  auditService = {
    logAudit: jest.fn().mockResolvedValue(undefined),
    logActivity: jest.fn().mockResolvedValue(undefined),
  };

  taskTimerAutoPauseService = {
    autoPauseRunningTask: jest.fn().mockResolvedValue({ paused: false }),
  };

  const module: TestingModule = await Test.createTestingModule({
    providers: [
      AuthSignInService,
      AuthSessionService,
      AuthProfileService,
      { provide: PrismaService, useValue: prisma },
      { provide: OtpService, useValue: otpService },
      { provide: OtpDispatchService, useValue: dispatch },
      { provide: JwtService, useValue: jwtService },
      { provide: UserCodeService, useValue: userCodeService },
      { provide: AuditService, useValue: auditService },
      { provide: TaskTimerAutoPauseService, useValue: taskTimerAutoPauseService },
      {
        provide: ConfigService,
        useValue: {
          get: jest.fn().mockReturnValue('test-jwt-secret'),
          getOrThrow: jest.fn().mockReturnValue('test-jwt-secret'),
        },
      },
    ],
  }).compile();

  const services = {
    authSignInService: module.get(AuthSignInService),
    authSessionService: module.get(AuthSessionService),
    authProfileService: module.get(AuthProfileService),
  };

  return { config: module.get(ConfigService), services, prisma, otpService, dispatch, jwtService, userCodeService, auditService, taskTimerAutoPauseService };
}
