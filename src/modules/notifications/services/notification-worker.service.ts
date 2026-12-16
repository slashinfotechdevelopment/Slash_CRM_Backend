import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { type ChannelEnvelope, NotificationEmailService } from './notification-email.service';
import { externalEnabled, notifyPolicy, policyLock, workerEnabled } from './notification-config.service';
import { deliveryEvent } from '../repositories/notification-events.repository';
import { NotificationEnvelope } from '../types/notification-envelope.types';
import { NotificationIngestService } from './notification-ingest.service';
import { type ClaimedDelivery, NotificationLeasesService } from './notification-leases.service';
import { NotificationRecipientsService } from './notification-recipients.service';
import { NotificationRecordsService } from './notification-records.service';
import { NotificationRemindersService } from './notification-reminders.service';
import { NotificationRetentionService } from './notification-retention.service';

const deliveryTransaction = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 20_000 };

@Injectable()
export class NotificationWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger("NotificationWorker");
  private timer?: ReturnType<typeof setInterval>;
  private pending?: Promise<void>;
  private stopping = false;

  constructor(private readonly db: PrismaService, private readonly ingest: NotificationIngestService,
    private readonly leases: NotificationLeasesService, private readonly recipients: NotificationRecipientsService,
    private readonly records: NotificationRecordsService, private readonly reminders: NotificationRemindersService,
    private readonly envelopes: NotificationEnvelope, private readonly email: NotificationEmailService,
    private readonly retention: NotificationRetentionService) {}

  onModuleInit() {
    if (!workerEnabled()) return;
    this.timer = setInterval(() => this.wake(), 30_000);
    this.timer.unref();
  }
  onModuleDestroy() { return this.stopAcquiring(); }

  async stopAcquiring() {
    this.stopping = true;
    clearInterval(this.timer);
    await this.pending;
  }

  private wake() {
    if (this.stopping || this.pending) return;
    this.pending = this.runBatch()
      .then(() => undefined)
      .catch(() => this.logger.warn('The notification worker could not finish the current batch.'))
      .finally(() => { this.pending = undefined; });
  }

  async runBatch(now = new Date()) {
    const queued = await this.ingest.tick(now);
    let processed = 0;
    while (!this.stopping && processed < 20) {
      const claim = await this.leases.claim(now);
      if (!claim) break;
      const envelope = await this.prepare(claim, now);
      if (envelope) {
        let result: Awaited<ReturnType<NotificationEmailService['deliver']>>;
        try { result = await this.email.deliver(envelope); } catch { result = 'UNCERTAIN'; }
        const end = new Date(Math.max(now.getTime(), Date.now()));
        await this.leases.settle(claim, result, end);
      }
      processed++;
    }
    if (!this.stopping && (workerEnabled() || process.env.NODE_ENV === 'test')) await this.retention.cleanup(now);
    return { queued, processed };
  }

  private async prepare(claim: ClaimedDelivery, now: Date): Promise<ChannelEnvelope | null> {
    return this.db.$transaction(async tx => {
      await policyLock(tx);
      if (!await this.leases.verify(tx, claim, now)) return null;
      const policy = await notifyPolicy(tx);
      if (!policy.processingEnabled || (claim.channel === 'IN_APP' ? !policy.inAppEnabled : !policy.emailEnabled || !externalEnabled())) {
        await this.leases.finish(tx, claim, 'SCHEDULED', 'CHANNEL_PAUSED', { finishedAt: null }, now);
        return null;
      }
      if (claim.eventAt.getTime() < now.getTime() - 7 * 86_400_000) {
        await this.leases.finish(tx, claim, 'CANCELLED', 'BACKLOG_EXPIRED', {}, now);
        return null;
      }
      const event = deliveryEvent(claim);
      const rule = await tx.notificationRule.findUnique({ where: { id: claim.ruleId } });
      const record = await this.records.load(tx, event);
      if (!rule?.active || rule.version !== claim.ruleVersion || !record || !await this.reminders.current(tx, event)) {
        await this.leases.finish(tx, claim, 'SUPPRESSED', 'SOURCE_OR_RULE_CHANGED', {}, now);
        return null;
      }
      const recipients = await this.recipients.resolve(tx, event, record, rule);
      if (!recipients.some(row => row.id === claim.recipientId && row.kind === claim.recipientKind)) {
        await this.leases.finish(tx, claim, 'SUPPRESSED', 'RECIPIENT_INELIGIBLE', {}, now);
        return null;
      }
      if (!claim.mandatory && claim.recipientKind === 'USER') {
        const preference = await tx.notificationPreference.findUnique({ where: { userId_module_channel: {
          userId: claim.recipientId, module: claim.module, channel: claim.channel,
        } } });
        if (preference?.enabled === false) {
          await this.leases.finish(tx, claim, 'SUPPRESSED', 'PREFERENCE_DISABLED', {}, now);
          return null;
        }
      }
      const destination = await this.recipients.destination(tx, claim.recipientId, event, record);
      const addressableRecord = { ...record, path: destination };
      if (claim.channel === 'IN_APP') {
        const content = await this.envelopes.inApp(tx, claim, addressableRecord);
        await this.leases.finish(tx, claim, content ? 'IN_APP_AVAILABLE' : 'SUPPRESSED',
          content ? null : 'TEMPLATE_UNAVAILABLE', content ? { title: content.subject, message: content.message } : {}, now);
        return null;
      }
      if (!this.email.available()) {
        await this.leases.finish(tx, claim, 'SCHEDULED', 'SMTP_UNAVAILABLE',
          { finishedAt: null, dueAt: new Date(now.getTime() + 60_000) }, now);
        return null;
      }
      const envelope = await this.envelopes.email(tx, claim, addressableRecord);
      if (!envelope) {
        await this.leases.finish(tx, claim, 'SUPPRESSED', 'EMAIL_CONTEXT_UNAVAILABLE', {}, now);
        return null;
      }
      await tx.notificationDelivery.update({ where: { id: claim.id }, data: { inFlight: true } });
      return envelope;
    }, deliveryTransaction);
  }
}
