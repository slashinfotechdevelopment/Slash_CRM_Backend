import { Injectable, UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { OtpService } from './otp.service';
import { TaskTimerAutoPauseService } from '../../tasks/services/task-timer-auto-pause.service';
import { activeLoginIdentity, canAuthenticate, resolveOtpPurpose } from '../utils/auth-eligibility.util';
import { Prisma } from '../../../generated/prisma/client';
import { VerifyOtpDto } from '../dto/verify-otp.dto';
import { RefreshTokenDto } from '../dto/refresh-token.dto';
import { AuditAction, OtpPurpose, SessionStatus, TaskPauseReason } from '../../../generated/prisma/enums';
import { hashToken, generateRawRefreshToken } from '../utils/auth-token.util';
import type { JwtPayload, AuthResponseData } from '../types/auth-session.types';
import { canUseDevelopmentOtp, isDevelopmentSession, newDevelopmentSessionId } from '../utils/development-otp.util';
import { invalidVerificationCode } from '../utils/otp-failure.util';

@Injectable()
export class AuthSessionService {
  private readonly sessionExpiryDays = 7;
  private readonly accessTokenExpiry = '24h';

  constructor(
    private readonly prisma: PrismaService,
    private readonly otpService: OtpService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
    private readonly taskTimerAutoPauseService: TaskTimerAutoPauseService,
  ) {}

  /**
   * Verifies OTP, marks email verified (if applicable), generates user session,
   * and issues JWT access token + refresh token.
   */
  async verifyOtp(dto: VerifyOtpDto, ipAddress?: string, userAgent?: string): Promise<AuthResponseData> {
    const started = performance.now();
    try {
      return await this.authenticateOtp(dto, ipAddress, userAgent);
    } catch (error) {
      if (!(error instanceof UnauthorizedException)) throw error;
      await delay(Math.max(0, 200 - (performance.now() - started)));
      throw invalidVerificationCode();
    }
  }

  private async authenticateOtp(dto: VerifyOtpDto, ipAddress?: string, userAgent?: string): Promise<AuthResponseData> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const eligible = await this.prisma.user.findFirst({ where: { email: normalizedEmail, ...activeLoginIdentity },
      select: { id: true, emailVerifiedAt: true } });
    const purpose = resolveOtpPurpose(dto.purpose, eligible);
    const userId = eligible && (purpose !== OtpPurpose.LOGIN || eligible.emailVerifiedAt) ? eligible.id : null;

    let otp: Awaited<ReturnType<OtpService['verifyOtp']>>;
    try {
      otp = await this.otpService.verifyOtp({
        email: normalizedEmail,
        otp: dto.otp,
        purpose,
        userId,
      });
    } catch (error) {
      if (!(error instanceof UnauthorizedException)) throw error;
      await this.auditService.logAudit({
        actorUserId: userId,
        action: AuditAction.LOGIN_FAILED,
        module: 'auth',
        entityType: 'User',
        entityId: userId,
        newValues: { reason: 'OTP verification failed' },
        ipAddress,
        userAgent,
      });

      throw error;
    }

    // 2. Fetch user with relations
    const user = await this.prisma.user.findFirst({
      where: {
        email: normalizedEmail,
        ...activeLoginIdentity,
      },
      include: {
        userType: true,
        userRoles: {
          include: { role: true },
        },
      },
    });

    if (!canAuthenticate(user) || user.id !== userId || (purpose === OtpPurpose.LOGIN && !user.emailVerifiedAt)) {
      throw invalidVerificationCode();
    }

    // 3. If email verification purpose, mark email verified
    if (purpose === OtpPurpose.EMAIL_VERIFICATION && !user.emailVerifiedAt) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { emailVerifiedAt: new Date() },
      });
    }

    // 4. Role codes for JWT
    const roleCodes = user.userRoles.map((ur) => ur.role.code);

    // 5. Generate secure session & refresh token
    const rawRefreshToken = generateRawRefreshToken();
    const hashedRefreshToken = hashToken(rawRefreshToken);
    const sessionExpiresAt = new Date(
      Date.now() + this.sessionExpiryDays * 24 * 60 * 60 * 1000,
    );

    const session = await this.prisma.userSession.create({
      data: {
        ...(otp.developmentOtp ? { id: newDevelopmentSessionId() } : {}),
        userId: user.id,
        refreshTokenHash: hashedRefreshToken,
        status: SessionStatus.ACTIVE,
        ipAddress: ipAddress || null,
        userAgent: userAgent?.substring(0, 500) || null,
        deviceName: userAgent ? userAgent.substring(0, 150) : null,
        lastUsedAt: new Date(),
        expiresAt: sessionExpiresAt,
      },
    });

    // 6. Sign compact JWT access token
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      userCode: user.userCode,
      userType: user.userType.code,
      roles: roleCodes,
      sessionId: session.id,
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.configService.getOrThrow<string>('JWT_SECRET'),
      expiresIn: this.accessTokenExpiry,
      jwtid: randomUUID(),
    });

    // 7. Audit log successful login
    await this.auditService.logAudit({
      actorUserId: user.id,
      action: AuditAction.LOGIN,
      module: 'auth',
      entityType: 'UserSession',
      entityId: session.id,
      newValues: {
        userId: user.id,
        userCode: user.userCode,
        sessionId: session.id,
      },
      ipAddress,
      userAgent,
    });

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      user: {
        id: user.id,
        userCode: user.userCode,
        name: user.name,
        email: user.email,
        userType: user.userType.code,
      },
    };
  }

  /**
   * Refreshes access token and rotates refresh token.
   */
  async refreshTokens(dto: RefreshTokenDto, ipAddress?: string, userAgent?: string): Promise<{ accessToken: string; refreshToken: string }> {
    const hashedToken = hashToken(dto.refreshToken);

    const session = await this.prisma.userSession.findFirst({
      where: {
        refreshTokenHash: hashedToken,
      },
      include: {
        user: {
          include: {
            userType: true,
            userRoles: {
              include: { role: true },
            },
          },
        },
      },
    });

    if (!session || session.status !== SessionStatus.ACTIVE) {
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }

    const now = new Date();
    const activeToken = { id: session.id, refreshTokenHash: hashedToken, status: SessionStatus.ACTIVE };
    if (session.expiresAt <= now) {
      await this.prisma.userSession.updateMany({
        where: { ...activeToken, expiresAt: { lte: now } },
        data: { status: SessionStatus.EXPIRED },
      });
      throw new UnauthorizedException('Refresh token has expired.');
    }

    const { user } = session;
    const blockedDevelopmentSession = isDevelopmentSession(session.id) &&
      !canUseDevelopmentOtp(this.configService);
    if (!canAuthenticate(user) || blockedDevelopmentSession) {
      await this.prisma.userSession.update({
        where: { id: session.id },
        data: { status: SessionStatus.REVOKED },
      });
      throw new UnauthorizedException('User account is inactive.');
    }

    // Refresh token rotation
    const newRawRefreshToken = generateRawRefreshToken();
    const newHashedRefreshToken = hashToken(newRawRefreshToken);
    const newExpiry = new Date(
      Date.now() + this.sessionExpiryDays * 24 * 60 * 60 * 1000,
    );

    const rotated = await this.prisma.userSession.updateMany({
      where: { ...activeToken, expiresAt: { gt: now } },
      data: {
        refreshTokenHash: newHashedRefreshToken,
        lastUsedAt: now,
        expiresAt: newExpiry,
        ipAddress: ipAddress || null,
        userAgent: userAgent?.substring(0, 500) || null,
      },
    });

    if (rotated.count !== 1) {
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }

    // Roles
    const roleCodes = user.userRoles.map((ur) => ur.role.code);

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      userCode: user.userCode,
      userType: user.userType.code,
      roles: roleCodes,
      sessionId: session.id,
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.configService.getOrThrow<string>('JWT_SECRET'),
      expiresIn: this.accessTokenExpiry,
      jwtid: randomUUID(),
    });

    return {
      accessToken,
      refreshToken: newRawRefreshToken,
    };
  }

  /**
   * Logs out the user from their current active session.
   * Atomically auto-pauses any running task timer and revokes the active session
   * in a single transaction to guarantee zero partial failure state.
   */
  async logout(userId: string, sessionId: string, ipAddress?: string, userAgent?: string): Promise<{ message: string }> {
    await this.prisma.$transaction(
      async (tx) => {
        // 1. Auto-pause running task timer before revoking session inside the same transaction
        await this.taskTimerAutoPauseService.autoPauseRunningTask(
          userId,
          TaskPauseReason.LOGOUT,
          undefined,
          tx,
        );

        // 2. Revoke the session inside the same transaction
        await tx.userSession.updateMany({
          where: {
            id: sessionId,
            userId,
            status: SessionStatus.ACTIVE,
          },
          data: {
            status: SessionStatus.REVOKED,
            revokedAt: new Date(),
          },
        });
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        timeout: 10000,
      },
    );

    await this.auditService.logAudit({
      actorUserId: userId,
      action: AuditAction.LOGOUT,
      module: 'auth',
      entityType: 'UserSession',
      entityId: sessionId,
      ipAddress,
      userAgent,
    });

    return { message: 'Logged out successfully.' };
  }

  /**
   * Logs out the user from ALL active sessions across devices.
   * Atomically auto-pauses any running task timer once and revokes all active sessions
   * in a single transaction to prevent inconsistent logout states.
   */
  async logoutAll(userId: string, ipAddress?: string, userAgent?: string): Promise<{ message: string }> {
    await this.prisma.$transaction(
      async (tx) => {
        // 1. Auto-pause running task timer exactly once before revoking all sessions inside the same transaction
        await this.taskTimerAutoPauseService.autoPauseRunningTask(
          userId,
          TaskPauseReason.LOGOUT,
          undefined,
          tx,
        );

        // 2. Revoke all user sessions inside the same transaction
        await tx.userSession.updateMany({
          where: {
            userId,
            status: SessionStatus.ACTIVE,
          },
          data: {
            status: SessionStatus.REVOKED,
            revokedAt: new Date(),
          },
        });
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        timeout: 10000,
      },
    );

    await this.auditService.logAudit({
      actorUserId: userId,
      action: AuditAction.LOGOUT,
      module: 'auth',
      entityType: 'User',
      entityId: userId,
      newValues: { action: 'LOGOUT_ALL_SESSIONS' },
      ipAddress,
      userAgent,
    });

    return { message: 'All active sessions have been revoked successfully.' };
  }
}
