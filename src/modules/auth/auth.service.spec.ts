import type { ConfigService } from '@nestjs/config';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { OtpPurpose, RecordStatus, SessionStatus, TaskPauseReason } from '../../generated/prisma/enums';
import { createAuthServiceFixture } from './utils/auth-test-fixture.util';

describe('AuthService', () => {
  let services: Awaited<ReturnType<typeof createAuthServiceFixture>>['services'];
  let config: ConfigService;
  let prisma: any;
  let otpService: any;
  let userCodeService: any;
  let auditService: any;
  let taskTimerAutoPauseService: any;
  let dispatch: Awaited<ReturnType<typeof createAuthServiceFixture>>['dispatch'];

  beforeEach(async () => {
    ({ config, services, prisma, otpService, dispatch, userCodeService, auditService, taskTimerAutoPauseService } = await createAuthServiceFixture());
  });

  describe('bootstrapSuperAdmin', () => {
    it('should successfully bootstrap the first Super Admin', async () => {
      prisma.user.findFirst.mockResolvedValue(null); // No super admin exists
      prisma.user.findUnique.mockResolvedValue(null); // Email not taken
      prisma.userType.findUnique.mockResolvedValue({ id: 'ut-sa', code: 'SUPER_ADMIN' });
      prisma.role.findUnique.mockResolvedValue({ id: 'r-sa', code: 'SUPER_ADMIN' });

      const createdUser = {
        id: 'u-1',
        userCode: 'SA001',
        name: 'Initial Super Admin',
        email: 'superadmin@slashinfotech.com',
        phone: '+919876543210',
        status: RecordStatus.ACTIVE,
        emailVerifiedAt: null,
      };

      prisma.user.create.mockResolvedValue(createdUser);

      const result = await services.authSignInService.bootstrapSuperAdmin({
        name: 'Initial Super Admin',
        email: 'superadmin@slashinfotech.com',
        phone: '+919876543210',
      });

      expect(result).toEqual({
        userCode: 'SA001',
        email: 'superadmin@slashinfotech.com',
      });
      expect(userCodeService.generateNextCode).toHaveBeenCalledWith('SUPER_ADMIN', prisma);
      expect(otpService.requestOtp).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'superadmin@slashinfotech.com',
          purpose: OtpPurpose.EMAIL_VERIFICATION,
        }),
      );
      expect(auditService.logAudit).toHaveBeenCalled();
    });

    it('requires explicit production enablement before reading or changing users', async () => {
      jest.spyOn(config, 'get').mockImplementation(key => key === 'NODE_ENV' ? 'production' : undefined);

      await expect(services.authSignInService.bootstrapSuperAdmin({
        name: 'Initial administrator', email: 'initial@example.invalid',
      })).rejects.toThrow(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();

      jest.spyOn(config, 'get').mockImplementation(key =>
        key === 'NODE_ENV' ? 'production' : key === 'SLASH_ENABLE_ADMIN_BOOTSTRAP' ? 'true' : undefined);
      prisma.user.findFirst.mockResolvedValue({ id: 'existing-sa' });
      await expect(services.authSignInService.bootstrapSuperAdmin({
        name: 'Initial administrator', email: 'initial@example.invalid',
      })).rejects.toThrow('Super Admin is already initialized');
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('should reject bootstrap if a Super Admin already exists', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: 'existing-sa' });

      await expect(
        services.authSignInService.bootstrapSuperAdmin({
          name: 'Another Admin',
          email: 'another@slashinfotech.com',
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('sendOtp', () => {
    it('queues an intent for an unknown address without looking up user eligibility during the request', async () => {
      prisma.user.findFirst.mockResolvedValue(null);

      const result = await services.authSignInService.sendOtp({
        email: 'nonexistent@slashinfotech.com',
        purpose: OtpPurpose.LOGIN,
      });

      expect(result.message).toBe('If your account is eligible, a verification code will be sent.');
      expect(dispatch.enqueue).toHaveBeenCalledWith(expect.objectContaining({ email: 'nonexistent@slashinfotech.com' }));
      expect(prisma.user.findFirst).not.toHaveBeenCalled();
      expect(otpService.requestOtp).not.toHaveBeenCalled();
    });

    it('uses the same response for an email verification intent', async () => {
      prisma.user.findFirst.mockResolvedValue({
        id: 'u-1',
        email: 'user@slashinfotech.com',
        status: RecordStatus.ACTIVE,
        emailVerifiedAt: new Date(),
        userType: { code: 'EMPLOYEE', status: RecordStatus.ACTIVE },
      });

      const result = await services.authSignInService.sendOtp({
        email: 'user@slashinfotech.com',
        purpose: OtpPurpose.EMAIL_VERIFICATION,
      });

      expect(result.message).toBe('If your account is eligible, a verification code will be sent.');
      expect(dispatch.enqueue).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'user@slashinfotech.com',
          purpose: OtpPurpose.EMAIL_VERIFICATION,
        }),
      );
      expect(prisma.user.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('verifyOtp', () => {
    it('uses the single sign-in flow to verify an account on its first successful login', async () => {
      const user = {
        id: 'fixture-user',
        userCode: 'EMP001',
        name: 'Test Employee',
        email: 'fixture@example.invalid',
        status: RecordStatus.ACTIVE,
        emailVerifiedAt: null,
        userType: { code: 'EMPLOYEE', status: RecordStatus.ACTIVE },
        userRoles: [],
      };
      prisma.user.findFirst.mockResolvedValue(user);
      prisma.userSession.create.mockResolvedValue({ id: 'fixture-session' });

      await expect(services.authSessionService.verifyOtp({ email: user.email, otp: '654321' }))
        .resolves.toMatchObject({ accessToken: 'mock-jwt-token' });

      expect(otpService.verifyOtp).toHaveBeenCalledWith({
        email: user.email, otp: '654321', purpose: OtpPurpose.EMAIL_VERIFICATION, userId: user.id,
      });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: user.id }, data: { emailVerifiedAt: expect.any(Date) },
      });
    });

    it('should issue access token and refresh token upon successful OTP verification', async () => {
      const mockUser = {
        id: 'u-1',
        userCode: 'SA001',
        name: 'Super Admin',
        email: 'admin@slashinfotech.com',
        phone: null,
        status: RecordStatus.ACTIVE,
        emailVerifiedAt: new Date(),
        userType: { code: 'SUPER_ADMIN', status: RecordStatus.ACTIVE },
        userRoles: [{ role: { code: 'SUPER_ADMIN' } }],
      };

      prisma.user.findFirst.mockResolvedValue(mockUser);
      prisma.userSession.create.mockResolvedValue({ id: 'sess-1' });

      const result = await services.authSessionService.verifyOtp({
        email: 'admin@slashinfotech.com',
        otp: '123456',
        purpose: OtpPurpose.LOGIN,
      });

      expect(result.accessToken).toBe('mock-jwt-token');
      expect(result.refreshToken).toBeDefined();
      expect(result.user.email).toBe('admin@slashinfotech.com');
      expect(prisma.userSession.create).toHaveBeenCalled();
      expect(auditService.logAudit).toHaveBeenCalled();
    });
  });

  describe('refreshTokens', () => {
    it('should rotate tokens for active session', async () => {
      const mockSession = {
        id: 'sess-1',
        status: SessionStatus.ACTIVE,
        expiresAt: new Date(Date.now() + 86400000),
        user: {
          id: 'u-1',
          userCode: 'SA001',
          email: 'admin@slashinfotech.com',
          status: RecordStatus.ACTIVE,
          deletedAt: null,
          userType: { code: 'SUPER_ADMIN', status: RecordStatus.ACTIVE },
          userRoles: [],
        },
      };

      prisma.userSession.findFirst.mockResolvedValue(mockSession);
      prisma.userSession.updateMany.mockResolvedValue({ count: 1 });

      const result = await services.authSessionService.refreshTokens({
        refreshToken: 'valid-refresh-token',
      });

      expect(result.accessToken).toBe('mock-jwt-token');
      expect(result.refreshToken).toBeDefined();
      expect(prisma.userSession.updateMany).toHaveBeenCalledWith(expect.objectContaining({
        where: {
          id: mockSession.id,
          status: SessionStatus.ACTIVE,
          refreshTokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
          expiresAt: { gt: expect.any(Date) },
        },
      }));

      prisma.userSession.updateMany.mockResolvedValue({ count: 0 });
      await expect(services.authSessionService.refreshTokens({ refreshToken: 'stale-token' }))
        .rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException if session is expired or not found', async () => {
      prisma.userSession.findFirst.mockResolvedValue(null);

      await expect(
        services.authSessionService.refreshTokens({ refreshToken: 'invalid-token' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should allow dev_ session refresh when common OTP is enabled and revoke it when turned off', async () => {
      const env: Record<string, string> = { NODE_ENV: 'development', DEV_DEFAULT_OTP_ENABLED: 'true' };
      jest.spyOn(config, 'get').mockImplementation((key: string) => env[key]);
      const mockSession = {
        id: 'dev_0123456789abcdef0123456789',
        status: SessionStatus.ACTIVE,
        expiresAt: new Date(Date.now() + 86400000),
        user: {
          id: 'u-1',
          userCode: 'SA001',
          email: 'admin@slashinfotech.com',
          status: RecordStatus.ACTIVE,
          deletedAt: null,
          authenticationRetiredAt: null,
          userType: { code: 'SUPER_ADMIN', status: RecordStatus.ACTIVE },
          userRoles: [],
        },
      };

      prisma.userSession.findFirst.mockResolvedValue(mockSession);
      prisma.userSession.updateMany.mockResolvedValue({ count: 1 });

      await expect(
        services.authSessionService.refreshTokens({ refreshToken: 'valid-dev-refresh-token' }),
      ).resolves.toMatchObject({ accessToken: 'mock-jwt-token' });

      env.DEV_DEFAULT_OTP_ENABLED = 'false';
      await expect(
        services.authSessionService.refreshTokens({ refreshToken: 'valid-dev-refresh-token' }),
      ).rejects.toThrow(UnauthorizedException);
      expect(prisma.userSession.update).toHaveBeenCalledWith({
        where: { id: mockSession.id },
        data: { status: SessionStatus.REVOKED },
      });
    });
  });

  describe('logout & logoutAll auto-pause integration', () => {
    it('logout should call autoPauseRunningTask with reason LOGOUT before revoking session', async () => {
      prisma.userSession.updateMany = jest.fn().mockResolvedValue({ count: 1 });

      const res = await services.authSessionService.logout('user-1', 'sess-1', '127.0.0.1', 'Jest');

      expect(taskTimerAutoPauseService.autoPauseRunningTask).toHaveBeenCalledWith(
        'user-1',
        TaskPauseReason.LOGOUT,
        undefined,
        prisma,
      );
      expect(prisma.userSession.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'sess-1',
          userId: 'user-1',
          status: SessionStatus.ACTIVE,
        },
        data: expect.objectContaining({
          status: SessionStatus.REVOKED,
        }),
      });
      expect(res.message).toBe('Logged out successfully.');
    });

    it('logoutAll should call autoPauseRunningTask with reason LOGOUT exactly once before revoking all sessions', async () => {
      prisma.userSession.updateMany = jest.fn().mockResolvedValue({ count: 3 });

      const res = await services.authSessionService.logoutAll('user-1', '127.0.0.1', 'Jest');

      expect(taskTimerAutoPauseService.autoPauseRunningTask).toHaveBeenCalledWith(
        'user-1',
        TaskPauseReason.LOGOUT,
        undefined,
        prisma,
      );
      expect(prisma.userSession.updateMany).toHaveBeenCalledWith({
        where: {
          userId: 'user-1',
          status: SessionStatus.ACTIVE,
        },
        data: expect.objectContaining({
          status: SessionStatus.REVOKED,
        }),
      });
      expect(res.message).toBe('All active sessions have been revoked successfully.');
    });
  });
});
