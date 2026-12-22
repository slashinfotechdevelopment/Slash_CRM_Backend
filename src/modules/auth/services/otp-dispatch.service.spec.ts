import { PrismaService } from '../../../database/prisma.service';
import { OtpPurpose } from '../../../generated/prisma/enums';
import { OtpDispatchRepository } from '../repositories/otp-dispatch.repository';
import { OtpDispatchService } from './otp-dispatch.service';
import { OtpService } from './otp.service';

describe('OTP sign-in dispatch', () => {
  const email = 'fixture@example.invalid';

  it.each([
    { verifiedAt: null, requested: undefined, expected: OtpPurpose.EMAIL_VERIFICATION },
    { verifiedAt: new Date(0), requested: undefined, expected: OtpPurpose.LOGIN },
    { verifiedAt: null, requested: OtpPurpose.LOGIN, expected: undefined },
    { verifiedAt: new Date(0), requested: OtpPurpose.EMAIL_VERIFICATION, expected: undefined },
  ])('selects the OTP purpose for an eligible account and honors explicit requests', async ({ verifiedAt, requested, expected }) => {
    const job = { id: 'dispatch-1', file: 'fixture' };
    const queue = {
      claim: jest.fn().mockResolvedValue([job]),
      withLease: jest.fn(async (_job, handle: () => Promise<void>) => handle()),
      read: jest.fn().mockResolvedValue({ queuedAt: Date.now(), request: { email, purpose: requested } }),
      finish: jest.fn(),
    };
    const prisma = { user: { findFirst: jest.fn().mockResolvedValue({ id: 'fixture-user', emailVerifiedAt: verifiedAt }) } };
    const otp = { requestOtp: jest.fn() };
    const service = new OtpDispatchService(
      queue as unknown as OtpDispatchRepository, prisma as unknown as PrismaService, otp as unknown as OtpService,
    );

    await service['run']();

    if (expected) {
      expect(otp.requestOtp).toHaveBeenCalledWith({
        email, purpose: expected, userId: 'fixture-user', dispatchId: job.id,
      });
    } else {
      expect(otp.requestOtp).not.toHaveBeenCalled();
    }
    expect(queue.finish).toHaveBeenCalledWith(job);
  });
});
