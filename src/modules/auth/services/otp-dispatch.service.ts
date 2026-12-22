import { HttpException, HttpStatus, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { OtpPurpose } from '../../../generated/prisma/enums';
import { OtpDispatchRepository, type OtpDispatch } from '../repositories/otp-dispatch.repository';
import { activeLoginIdentity, resolveOtpPurpose } from '../utils/auth-eligibility.util';
import { OtpService } from './otp.service';

@Injectable()
export class OtpDispatchService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OtpDispatchService.name);
  private timer?: ReturnType<typeof setInterval>;
  private pending?: Promise<void>;

  constructor(private readonly queue: OtpDispatchRepository, private readonly prisma: PrismaService,
    private readonly otp: OtpService) {}

  onModuleInit() {
    this.timer = setInterval(() => this.wake(), 250);
    this.timer.unref();
  }

  onModuleDestroy() { return this.stopAcquiring(); }

  async stopAcquiring() {
    clearInterval(this.timer);
    await this.pending;
  }

  private wake() {
    if (!this.pending) this.pending = this.run()
      .catch(() => this.logger.warn('The OTP dispatch queue could not be processed.'))
      .finally(() => { this.pending = undefined; });
  }

  async enqueue(request: OtpDispatch) {
    await this.queue.enqueue(request);
  }

  private async run() {
    const jobs = await this.queue.claim(4);
    const settled = await Promise.allSettled(jobs.map(job => this.queue.withLease(job, async () => {
      const entry = await this.queue.read(job);
      if (!entry) {
        await this.queue.finish(job);
        this.logger.warn('An unreadable OTP dispatch was discarded.');
        return;
      }
      if (Date.now() - entry.queuedAt > 90_000) {
        await this.queue.finish(job);
        return;
      }
      const { request } = entry;
      try {
        const user = await this.prisma.user.findFirst({ where: { email: request.email, ...activeLoginIdentity },
          select: { id: true, emailVerifiedAt: true } });
        const purpose = resolveOtpPurpose(request.purpose, user);
        if (user && Boolean(user.emailVerifiedAt) === (purpose === OtpPurpose.LOGIN))
          await this.otp.requestOtp({ ...request, purpose, userId: user.id, dispatchId: job.id });
      } catch (error) {
        if (!(error instanceof HttpException) || error.getStatus() !== HttpStatus.TOO_MANY_REQUESTS) {
          const retried = await this.queue.retry(job, entry.queuedAt);
          this.logger.warn(retried ? 'An OTP dispatch is scheduled for retry.' : 'An OTP dispatch expired after failures.');
          return;
        }
      }
      await this.queue.finish(job);
    })));
    if (settled.some(result => result.status === 'rejected'))
      this.logger.warn('One or more OTP dispatches could not finish their lease.');
  }
}
