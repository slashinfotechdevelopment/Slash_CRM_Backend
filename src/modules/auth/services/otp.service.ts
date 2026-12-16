import {
  HttpException,
  HttpStatus,
  ServiceUnavailableException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { PrismaService } from '../../../database/prisma.service';
import { EmailService } from '../../../common/email/email.service';
import { Prisma } from '../../../generated/prisma/client';
import { otpEmail } from '../utils/otp-email.util';
import { OtpPurpose, OtpStatus } from '../../../generated/prisma/enums';
import { invalidVerificationCode } from '../utils/otp-failure.util';

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);
  private readonly otpExpiryMinutes = 2;
  private readonly resendCooldownSeconds = 60;
  private readonly maxAttempts = 5;

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Hashes an OTP with HMAC SHA-256 using server secret.
   * Plain OTP values are NEVER persisted to the database.
   */
  private hashOtp(otp: string, development = false): string {
    const purpose = development ? 'development-verification\0' : 'verification\0';
    return this.otpHmac().update(purpose).update(otp).digest('hex');
  }

  private otpHmac() {
    return crypto.createHmac('sha256', Buffer.from(this.configService.getOrThrow<string>('OTP_HMAC_SECRET'), 'hex'));
  }

  /**
   * Checks if dev default OTP mode is enabled via environment variables.
   * Controlled by DEV_DEFAULT_OTP_ENABLED or DEV_OTP_ENABLED or DEFAULT_OTP_ENABLED ('true' or '1').
   */
  isDevOtpEnabled(): boolean {
    const environment = this.configService.get<string>('NODE_ENV');
    if (environment !== 'development' && environment !== 'test') return false;
    const custom = this.configService.get<string>('DEV_DEFAULT_OTP') ??
      this.configService.get<string>('DEFAULT_OTP');
    if (custom !== undefined && !/^\d{6}$/.test(String(custom).trim())) return false;
    const raw =
      this.configService.get<string | boolean>('DEV_DEFAULT_OTP_ENABLED') ??
      this.configService.get<string | boolean>('DEV_OTP_ENABLED') ??
      this.configService.get<string | boolean>('DEFAULT_OTP_ENABLED');

    if (typeof raw === 'boolean') {
      return raw;
    }
    if (!raw) {
      return false;
    }
    const val = String(raw).trim().toLowerCase();
    return val === 'true' || val === '1';
  }

  /**
   * Retrieves the configured default OTP for development mode (defaults to '123456').
   */
  getDevDefaultOtp(): string {
    const custom =
      this.configService.get<string>('DEV_DEFAULT_OTP') ??
      this.configService.get<string>('DEFAULT_OTP');

    return custom ? String(custom).trim() : '123456';
  }

  /**
   * Generates a cryptographically secure 6-digit numeric OTP.
   */
  private generateSecureOtp(): string {
    return crypto.randomInt(100000, 1000000).toString();
  }

  private dispatchOtp(id: string): string {
    // Reuse the code for an already persisted dispatch if SMTP acceptance was interrupted.
    const digest = this.otpHmac().update('delivery\0').update(id).digest();
    return String(100000 + (digest.readUIntBE(0, 6) % 900000));
  }

  /**
   * Constant-time comparison between computed hash and stored hash
   * to protect against timing attacks.
   */
  private verifyHashConstantTime(computedHash: string, storedHash: string): boolean {
    const bufferA = Buffer.from(computedHash, 'hex');
    const bufferB = Buffer.from(storedHash, 'hex');

    if (bufferA.length !== bufferB.length) {
      return false;
    }

    return crypto.timingSafeEqual(bufferA, bufferB);
  }

  /**
   * Requests and sends an OTP to the given email.
   * Handles 60s cooldown, invalidating previous pending OTPs,
   * hashing, and sending email.
   */
  async requestOtp(params: {
    email: string;
    purpose: OtpPurpose;
    userId?: string | null;
    ipAddress?: string | null;
    userAgent?: string | null;
    dispatchId?: string;
  }): Promise<{ cooldownSecondsRemaining: number }> {
    const email = params.email.trim().toLowerCase();
    const { purpose } = params;
    const dev = this.isDevOtpEnabled();
    const code = dev ? this.getDevDefaultOtp() : params.dispatchId ? this.dispatchOtp(params.dispatchId) : this.generateSecureOtp();
    const otpHash = this.hashOtp(code, dev);
    for (let attempt = 0; ; attempt++) {
      try {
        const deliver = await this.prisma.$transaction(async tx => {
          const now = new Date();
          if (params.dispatchId) {
            const previous = await tx.otpRequest.findUnique({ where: { id: params.dispatchId } });
            if (previous)
              return previous.status === OtpStatus.PENDING && previous.expiresAt > now &&
                previous.otpHash === otpHash && previous.userId === params.userId;
          }
          const where = { email, purpose, status: OtpStatus.PENDING };
          const latest = await tx.otpRequest.findFirst({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
          if (latest) {
            const elapsed = Math.floor((now.getTime() - latest.createdAt.getTime()) / 1000);
            if (elapsed < this.resendCooldownSeconds) this.cooldown(this.resendCooldownSeconds - elapsed);
            await tx.otpRequest.updateMany({ where, data: { status: OtpStatus.CANCELLED } });
          }
          await tx.otpRequest.create({ data: {
            id: params.dispatchId,
            email, purpose, otpHash, status: OtpStatus.PENDING, attempts: 0,
            maxAttempts: this.maxAttempts, expiresAt: new Date(now.getTime() + this.otpExpiryMinutes * 60000),
            userId: params.userId ?? null, requestIp: params.ipAddress ?? null, userAgent: params.userAgent?.slice(0, 500) ?? null,
          } });
          return true;
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
        if (!deliver) return { cooldownSecondsRemaining: this.resendCooldownSeconds };
        break;
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2034') throw error;
        if (attempt >= 2) throw new ServiceUnavailableException('Verification is temporarily unavailable.');
        await delay(16 * (2 ** attempt) + crypto.randomInt(0, 25));
      }
    }
    if (dev) {
      this.logger.warn('Development OTP mode is active. Email dispatch skipped.');
    } else {
      const { subject, html, text } = otpEmail(code, purpose, this.otpExpiryMinutes);
      await this.emailService.sendEmail(email, subject, html, text, { privateDelivery: true });
    }
    return { cooldownSecondsRemaining: this.resendCooldownSeconds };
  }

  private cooldown(seconds: number): never {
    throw new HttpException({
      success: false, message: `Please wait ${seconds} seconds before requesting a new OTP.`, cooldownSecondsRemaining: seconds,
    }, HttpStatus.TOO_MANY_REQUESTS);
  }

  /**
   * Verifies an OTP for given email and purpose.
   */
  async verifyOtp(params: {
    email: string;
    otp: string;
    purpose: OtpPurpose;
    userId?: string | null;
  }): Promise<{ verified: boolean; otpRequestId: string; userId: string | null }> {
    const email = params.email.trim().toLowerCase();
    const computedHash = this.hashOtp(params.otp);
    const developmentHash = this.isDevOtpEnabled() ? this.hashOtp(params.otp, true) : undefined;
    for (;;) {
      const row = await this.prisma.otpRequest.findFirst({
        where: { email, purpose: params.purpose, status: OtpStatus.PENDING },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      if (!row || params.userId === null || (params.userId !== undefined && row.userId !== params.userId)) {
        this.verifyHashConstantTime(computedHash, this.hashOtp(''));
        throw invalidVerificationCode();
      }
      const now = new Date();
      const current = { id: row.id, status: OtpStatus.PENDING, attempts: row.attempts };
      if (row.expiresAt <= now) {
        await this.prisma.otpRequest.updateMany({ where: current, data: { status: OtpStatus.EXPIRED } });
        throw invalidVerificationCode();
      }
      if (row.attempts >= row.maxAttempts) {
        await this.prisma.otpRequest.updateMany({ where: current, data: { status: OtpStatus.LOCKED } });
        throw invalidVerificationCode();
      }
      const where = { ...current, expiresAt: { gt: now } };
      if (this.verifyHashConstantTime(computedHash, row.otpHash) ||
        (developmentHash && this.verifyHashConstantTime(developmentHash, row.otpHash))) {
        const write = await this.prisma.otpRequest.updateMany({
          where, data: { status: OtpStatus.VERIFIED, verifiedAt: now, consumedAt: now },
        });
        if (write.count === 1) return { verified: true, otpRequestId: row.id, userId: row.userId };
        continue;
      }
      const attempts = row.attempts + 1;
      const locked = attempts >= row.maxAttempts;
      const write = await this.prisma.otpRequest.updateMany({
        where, data: { attempts, status: locked ? OtpStatus.LOCKED : OtpStatus.PENDING },
      });
      if (write.count !== 1) continue;
      throw invalidVerificationCode();
    }
  }

}

