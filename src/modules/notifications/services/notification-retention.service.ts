import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { SettingsStoreService, type Actor } from '../../settings/services/settings-store.service';
import { permission } from '../utils/notification-config-input.util';
import { notifyPolicy, policyLock } from './notification-config.service';

function terminal(cutoff: Date): Prisma.NotificationDeliveryWhereInput {
  return { purgedAt: null, finishedAt: { lt: cutoff }, OR: [
    { state: { in: ['SMTP_ACCEPTED', 'SUPPRESSED', 'CANCELLED'] } },
    { state: 'IN_APP_AVAILABLE', OR: [{ readAt: { not: null } }, { archivedAt: { not: null } }] },
  ] };
}

@Injectable()
export class NotificationRetentionService {
  constructor(private readonly db: PrismaService, private readonly settings: SettingsStoreService) {}

  preview(actor: Actor, now = new Date()) {
    return this.settings.read(actor, permission.retention, async tx => {
      const settings = await notifyPolicy(tx);
      const cutoff = new Date(now.getTime() - settings.retentionDays * 86_400_000);
      return { active: settings.retentionEnabled, processing: settings.processingEnabled, cutoff,
        eligible: await tx.notificationDelivery.count({ where: terminal(cutoff) }) };
    });
  }

  cleanup(now = new Date()) {
    return this.db.$transaction(async tx => {
      await policyLock(tx);
      const policy = await notifyPolicy(tx);
      if (!policy.retentionEnabled || !policy.processingEnabled) return 0;
      const where = terminal(new Date(now.getTime() - policy.retentionDays * 86_400_000));
      const ids = (await tx.notificationDelivery.findMany({ where, select: { id: true },
        orderBy: [{ finishedAt: 'asc' }, { id: 'asc' }], take: 100 })).map(row => row.id);
      const purged = await tx.notificationDelivery.updateMany({ where: { id: { in: ids }, ...where }, data: {
        purgedAt: now, title: null, message: null, failureReason: null, readAt: null, archivedAt: null,
        context: { purged: true }, recordId: '', sourceId: null, recipientId: '', eventId: '', ruleId: '',
        templateId: null, templateVersion: null, leaseToken: null, leaseUntil: null,
      } });
      await tx.notificationAttempt.deleteMany({ where: { deliveryId: { in: ids }, delivery: { purgedAt: now } } });
      return purged.count;
    }, { isolationLevel: 'ReadCommitted' });
  }
}
