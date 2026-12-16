import { Test, TestingModule } from '@nestjs/testing';
import { randomBytes } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { HttpException, UnauthorizedException } from '@nestjs/common';
import { OtpService } from './otp.service';
import { PrismaService } from '../../../database/prisma.service';
import { EmailService } from '../../../common/email/email.service';
import { Prisma } from '../../../generated/prisma/client';
import { OtpPurpose, OtpStatus } from '../../../generated/prisma/enums';

describe('OtpService', () => {
  let service: OtpService;
  let prisma: any;
  let emailService: any;
  let configuration: Record<string, string | boolean>;

  beforeEach(async () => {
    configuration = {};
    prisma = {
      $transaction: jest.fn(work => work(prisma)),
      otpRequest: {
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
    };

    emailService = {
      sendEmail: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OtpService,
        { provide: PrismaService, useValue: prisma },
        { provide: EmailService, useValue: emailService },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => configuration[key]),
            getOrThrow: jest.fn().mockReturnValue(randomBytes(32).toString('hex')),
          },
        },
      ],
    }).compile();

    service = module.get<OtpService>(OtpService);
  });

  it.each([undefined, 'production', 'staging', 'develpment'])('disables fixed OTP for environment %s', environment => {
    if (environment !== undefined) configuration.NODE_ENV = environment;
    configuration.DEV_DEFAULT_OTP_ENABLED = true;
    expect(service.isDevOtpEnabled()).toBe(false);
  });

  it.each(['development', 'test'])('checks the opt-in and override in %s', environment => {
    configuration.NODE_ENV = environment;
    expect(service.isDevOtpEnabled()).toBe(false);
    configuration.DEV_DEFAULT_OTP_ENABLED = 'yes';
    expect(service.isDevOtpEnabled()).toBe(false);
    configuration.DEV_DEFAULT_OTP_ENABLED = '1';
    expect(service.isDevOtpEnabled()).toBe(true);
    configuration.DEV_DEFAULT_OTP = 'invalid';
    expect(service.isDevOtpEnabled()).toBe(false);
  });

  it('rejects a pending development challenge in production', async () => {
    configuration = { NODE_ENV: 'development', DEV_DEFAULT_OTP_ENABLED: true };
    const email = 'dev@example.invalid';
    const purpose = OtpPurpose.LOGIN;
    const userId = 'user-1';
    prisma.otpRequest.findFirst.mockResolvedValueOnce(null);
    await service.requestOtp({ email, purpose, userId });
    const { otpHash } = prisma.otpRequest.create.mock.calls[0][0].data;
    prisma.otpRequest.findFirst.mockResolvedValue({
      id: 'dev-challenge', userId, otpHash, attempts: 0, maxAttempts: 5,
      expiresAt: new Date(Date.now() + 60_000),
    });
    prisma.otpRequest.updateMany.mockResolvedValue({ count: 1 });
    const params = { email, purpose, userId, otp: service.getDevDefaultOtp() };
    configuration.NODE_ENV = 'production';
    await expect(service.verifyOtp(params)).rejects.toThrow(UnauthorizedException);
    configuration.NODE_ENV = 'development';
    await expect(service.verifyOtp(params)).resolves.toMatchObject({ verified: true, userId });
  });

  describe('requestOtp', () => {
    it('should generate, hash and save an OTP and send an email', async () => {
      prisma.otpRequest.findFirst.mockResolvedValue(null);
      prisma.otpRequest.create.mockResolvedValue({ id: 'otp-1' });

      const result = await service.requestOtp({
        email: 'test@slashinfotech.com',
        purpose: OtpPurpose.LOGIN,
      });

      expect(result).toEqual({ cooldownSecondsRemaining: 60 });
      expect(prisma.otpRequest.create).toHaveBeenCalled();
      const createArgs = prisma.otpRequest.create.mock.calls[0][0].data;
      expect(createArgs.email).toBe('test@slashinfotech.com');
      expect(createArgs.purpose).toBe(OtpPurpose.LOGIN);
      expect(createArgs.status).toBe(OtpStatus.PENDING);
      expect(createArgs.otpHash).toBeDefined();
      // Ensure plain OTP is not in the stored object
      expect(createArgs.otp).toBeUndefined();
      expect(emailService.sendEmail).toHaveBeenCalledWith(
        'test@slashinfotech.com', expect.any(String), expect.any(String), expect.any(String),
        { privateDelivery: true },
      );
    });

    it('should use default OTP 123456 and skip email dispatch when DEV_DEFAULT_OTP_ENABLED is true', async () => {
      // Mock ConfigService to return true for DEV_DEFAULT_OTP_ENABLED
      jest.spyOn(service, 'isDevOtpEnabled').mockReturnValue(true);
      jest.spyOn(service, 'getDevDefaultOtp').mockReturnValue('123456');

      prisma.otpRequest.findFirst.mockResolvedValue(null);
      prisma.otpRequest.create.mockResolvedValue({ id: 'otp-dev-1' });

      const result = await service.requestOtp({
        email: 'dev@slashinfotech.com',
        purpose: OtpPurpose.LOGIN,
      });

      expect(result).toEqual({ cooldownSecondsRemaining: 60 });
      expect(prisma.otpRequest.create).toHaveBeenCalled();
      const createArgs = prisma.otpRequest.create.mock.calls[0][0].data;
      expect(createArgs.email).toBe('dev@slashinfotech.com');
      expect(createArgs.otpHash).toBeDefined();
      // Crucial: email dispatch must NOT be called in dev mode
      expect(emailService.sendEmail).not.toHaveBeenCalled();
    });

    it('reports exhausted transaction conflicts as retryable worker failure', async () => {
      prisma.$transaction.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('Fixture conflict', {
        code: 'P2034', clientVersion: 'test',
      }));
      await expect(service.requestOtp({ email: 'fixture@example.invalid', purpose: OtpPurpose.LOGIN }))
        .rejects.toMatchObject({ status: 503 });
      expect(prisma.$transaction).toHaveBeenCalledTimes(3);
      expect(emailService.sendEmail).not.toHaveBeenCalled();
    });

    it('should enforce 60-second cooldown', async () => {
      // Pending OTP created 20 seconds ago
      prisma.otpRequest.findFirst.mockResolvedValue({
        id: 'otp-recent',
        createdAt: new Date(Date.now() - 20 * 1000),
      });

      await expect(
        service.requestOtp({
          email: 'test@slashinfotech.com',
          purpose: OtpPurpose.LOGIN,
        }),
      ).rejects.toThrow(HttpException);
    });

    it('should invalidate previous pending OTPs when requesting after cooldown', async () => {
      // Pending OTP created 70 seconds ago
      prisma.otpRequest.findFirst.mockResolvedValue({
        id: 'otp-old',
        createdAt: new Date(Date.now() - 70 * 1000),
      });
      prisma.otpRequest.updateMany.mockResolvedValue({ count: 1 });
      prisma.otpRequest.create.mockResolvedValue({ id: 'otp-new' });

      await service.requestOtp({
        email: 'test@slashinfotech.com',
        purpose: OtpPurpose.LOGIN,
      });

      expect(prisma.otpRequest.updateMany).toHaveBeenCalledWith({
        where: {
          email: 'test@slashinfotech.com',
          purpose: OtpPurpose.LOGIN,
          status: OtpStatus.PENDING,
        },
        data: {
          status: OtpStatus.CANCELLED,
        },
      });
    });
  });

  describe('verifyOtp', () => {
    it('should throw UnauthorizedException if OTP request does not exist', async () => {
      prisma.otpRequest.findFirst.mockResolvedValue(null);

      await expect(
        service.verifyOtp({
          email: 'test@slashinfotech.com',
          otp: '123456',
          purpose: OtpPurpose.LOGIN,
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException if OTP has expired', async () => {
      prisma.otpRequest.findFirst.mockResolvedValue({
        id: 'otp-expired',
        expiresAt: new Date(Date.now() - 60 * 1000),
        attempts: 0,
        maxAttempts: 5,
      });
      prisma.otpRequest.updateMany.mockResolvedValue({ count: 1 });

      await expect(
        service.verifyOtp({
          email: 'test@slashinfotech.com',
          otp: '123456',
          purpose: OtpPurpose.LOGIN,
        }),
      ).rejects.toThrow('Invalid or expired verification code.');
    });

    it('should increment attempts and lock if max attempts reached', async () => {
      prisma.otpRequest.findFirst.mockResolvedValue({
        id: 'otp-attempt-4',
        expiresAt: new Date(Date.now() + 180 * 1000),
        attempts: 4,
        maxAttempts: 5,
        otpHash: 'mismatched-hash',
      });
      prisma.otpRequest.updateMany.mockResolvedValue({ count: 1 });

      await expect(
        service.verifyOtp({
          email: 'test@slashinfotech.com',
          otp: '123456',
          purpose: OtpPurpose.LOGIN,
        }),
      ).rejects.toThrow('Invalid or expired verification code.');

      expect(prisma.otpRequest.updateMany).toHaveBeenCalledWith({
        where: { id: 'otp-attempt-4', status: OtpStatus.PENDING, attempts: 4, expiresAt: { gt: expect.any(Date) } },
        data: { attempts: 5, status: OtpStatus.LOCKED },
      });
    });
  });
});

