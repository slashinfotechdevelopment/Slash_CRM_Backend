import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { Prisma, type NotificationDelivery, type NotificationDeliveryState } from '../../../generated/prisma/client';
import type { Tx } from '../../settings/services/settings-store.service';
import { externalEnabled, notifyPolicy, policyLock } from './notification-config.service';

const leaseMs = 180_000;
const maxAutomaticDelay = 120;
export const claimable = ['PENDING', 'SCHEDULED', 'RETRY_SCHEDULED'] as const;
const isolation = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted };
export type ClaimedDelivery = NotificationDelivery & { leaseToken: string };
export const retryDelay = (retry: number) => Math.min(maxAutomaticDelay, 2 ** Math.max(0, retry - 1)) * 60_000;

@Injectable()
export class NotificationLeasesService {
  constructor(private readonly db: PrismaService) {}

  claim(now = new Date()): Promise<ClaimedDelivery | null> {
    return this.db.$transaction(async tx => {
      const policy = await notifyPolicy(tx);
      if (!policy.processingEnabled) return null;
      await this.recover(tx, now);
      const channels = [...(policy.inAppEnabled ? ['IN_APP'] : []), ...(policy.emailEnabled && externalEnabled() ? ['EMAIL'] : [])];
      if (!channels.length) return null;
      const [row] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM notification_deliveries
        WHERE state IN (${Prisma.join(claimable)}) AND channel IN (${Prisma.join(channels)}) AND due_at <= ${now}
        ORDER BY due_at,id LIMIT 1 FOR UPDATE SKIP LOCKED`;
      if (!row) return null;
      const leaseToken = randomUUID();
      const delivery = await tx.notificationDelivery.update({ where: { id: row.id }, data: { state: 'PROCESSING', leaseToken,
        leaseUntil: new Date(now.getTime() + leaseMs), inFlight: false, lastAttemptAt: now, attempts: { increment: 1 } } });
      await tx.notificationAttempt.create({ data: { deliveryId: delivery.id, number: delivery.attempts, outcome: 'PROCESSING', startedAt: now } });
      return { ...delivery, leaseToken };
    }, isolation);
  }

  private async recover(tx: Tx, now: Date) {
    const stale = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM notification_deliveries
      WHERE state='PROCESSING' AND lease_until <= ${now} ORDER BY lease_until,id LIMIT 10 FOR UPDATE SKIP LOCKED`;
    for (const { id } of stale) {
      const delivery = await tx.notificationDelivery.findUniqueOrThrow({ where: { id } });
      const state = delivery.inFlight ? 'UNCERTAIN' : 'RETRY_SCHEDULED';
      const reason = delivery.inFlight ? 'LEASE_EXPIRED_IN_FLIGHT' : 'LEASE_EXPIRED_BEFORE_SEND';
      await tx.notificationDelivery.update({ where: { id }, data: { state, inFlight: false, leaseToken: null, leaseUntil: null,
        dueAt: now, finishedAt: delivery.inFlight ? now : null, failureReason: reason } });
      await tx.notificationAttempt.update({ where: { deliveryId_number: { deliveryId: id, number: delivery.attempts } },
        data: { outcome: state, finishedAt: now, reason } });
    }
  }

  async verify(tx: Tx, claim: ClaimedDelivery, now = new Date()) {
    const [owned] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM notification_deliveries
      WHERE id=${claim.id} AND state='PROCESSING' AND lease_token=${claim.leaseToken} AND lease_until>${now} FOR UPDATE`;
    return !!owned;
  }

  async finish(tx: Tx, claim: ClaimedDelivery, state: NotificationDeliveryState, reason: string | null,
    extra: Prisma.NotificationDeliveryUpdateInput = {}, now = new Date()) {
    if (!await this.verify(tx, claim, now)) return false;
    await tx.notificationDelivery.update({ where: { id: claim.id }, data: { state, failureReason: reason, finishedAt: now,
      leaseToken: null, leaseUntil: null, inFlight: false, ...extra } });
    await tx.notificationAttempt.update({ where: { deliveryId_number: { deliveryId: claim.id, number: claim.attempts } },
      data: { outcome: state, reason, finishedAt: now } });
    return true;
  }

  settle(claim: ClaimedDelivery, result: 'SMTP_ACCEPTED' | 'RETRYABLE' | 'FAILED' | 'UNCERTAIN', now = new Date()) {
    return this.db.$transaction(async tx => {
      await policyLock(tx);
      const policy = await notifyPolicy(tx);
      if (result !== 'RETRYABLE') return this.finish(tx, claim, result,
        result === 'SMTP_ACCEPTED' ? null : result === 'UNCERTAIN' ? 'SMTP_ACCEPTANCE_UNCERTAIN' : 'SMTP_REJECTED', {}, now);
      const retryCount = claim.retryCount + 1;
      if (retryCount >= policy.maxAttempts) return this.finish(tx, claim, 'FAILED', 'RETRY_LIMIT_REACHED', { retryCount }, now);
      return this.finish(tx, claim, 'RETRY_SCHEDULED', 'SMTP_CONFIRMED_TRANSIENT', {
        retryCount, dueAt: new Date(now.getTime() + retryDelay(retryCount)), finishedAt: null,
      }, now);
    }, isolation);
  }
}
