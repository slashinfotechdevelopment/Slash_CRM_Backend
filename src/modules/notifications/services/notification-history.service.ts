import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { NotificationDeliveryState } from '../../../generated/prisma/enums';
import { choice, idText, object, pageNumbers, requiredText } from '../../settings/utils/settings-input.util';
import { SettingsStoreService, type Actor } from '../../settings/services/settings-store.service';
import { bool, channels, permission } from '../utils/notification-config-input.util';
import { deliveryEvent, modules } from '../repositories/notification-events.repository';
import { NotificationRecordAccessService } from './notification-record-access.service';
import { NotificationRecordsService } from './notification-records.service';

@Injectable()
export class NotificationHistoryService {
  constructor(private readonly settings: SettingsStoreService, private readonly records: NotificationRecordsService,
    private readonly access: NotificationRecordAccessService) {}

  list(actor: Actor, input: unknown) {
    const body = object(input, ['page', 'limit', 'state', 'channel', 'module']);
    const { page, size, skip } = pageNumbers(body.page, body.limit);
    return this.settings.read(actor, permission.history, async tx => {
      const where = { purgedAt: null,
        state: body.state === undefined ? undefined : choice(body.state, Object.values(NotificationDeliveryState), 'delivery status'),
        channel: body.channel === undefined ? undefined : choice(body.channel, channels, 'channel'),
        module: body.module === undefined ? undefined : choice(body.module, modules, 'module'),
      };
      const visible = [];
      let cursor: string | undefined;
      do {
        const source = await tx.notificationDelivery.findMany({ where, take: 100, orderBy: [{ eventAt: 'desc' }, { id: 'desc' }],
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });
        for (const row of source) {
          const event = deliveryEvent(row), record = await this.records.load(tx, event);
          if (!record || !await this.access.allowed(tx, actor, event, record)) continue;
          visible.push({ id: row.id, eventType: row.eventType, module: row.module, recordId: row.recordId,
            recipientId: row.recipientId, recipientKind: row.recipientKind, channel: row.channel, state: row.state,
            scheduledAt: row.dueAt, processedAt: row.finishedAt, attempts: row.attempts, lastAttemptAt: row.lastAttemptAt,
            nextRetryAt: row.state === 'RETRY_SCHEDULED' ? row.dueAt : null, failureReason: row.failureReason,
            templateId: row.templateId, templateVersion: row.templateVersion });
        }
        cursor = source.length === 100 ? source[source.length - 1].id : undefined;
      } while (cursor);
      const items = visible.slice(skip, skip + size), ids = items.map(row => row.id);
      const attempts = await tx.notificationAttempt.findMany({ where: { deliveryId: { in: ids } },
        select: { deliveryId: true, number: true, startedAt: true, finishedAt: true, outcome: true,
          actorId: true, reason: true, operatorReason: true }, orderBy: { number: 'desc' } });
      return { page, size, total: visible.length, items: items.map(row => ({
        ...row, history: attempts.filter(attempt => attempt.deliveryId === row.id).slice(0, 12),
      })) };
    });
  }

  retry(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['reason', 'acknowledgeUncertain']);
    const reason = requiredText(body.reason, 'retry reason', 300);
    if (reason.length < 8 || /https?:\/\/|[a-z0-9_-]{32,}/i.test(reason)) throw new ConflictException('Give a reason without URLs or credentials.');
    return this.settings.write(actor, permission.retry, async tx => {
      await this.settings.allow(tx, actor, permission.history);
      const key = idText(id);
      await tx.$queryRaw`SELECT id FROM notification_deliveries WHERE id=${key} FOR UPDATE`;
      const row = await tx.notificationDelivery.findUnique({ where: { id: key } });
      if (!row || row.purgedAt) throw new NotFoundException('Notification delivery is unavailable.');
      const event = deliveryEvent(row), record = await this.records.load(tx, event);
      if (!record || !await this.access.allowed(tx, actor, event, record)) throw new NotFoundException('Notification delivery is unavailable.');
      if (row.state === 'UNCERTAIN' && !bool(body.acknowledgeUncertain, 'manual responsibility for uncertain delivery')) {
        throw new ConflictException('Confirm that SMTP acceptance was checked before requeueing.');
      }
      if (!['UNCERTAIN','FAILED'].includes(row.state) || row.channel !== 'EMAIL') throw new ConflictException('This delivery cannot be retried.');
      const now = new Date();
      await tx.notificationAttempt.create({ data: { deliveryId: row.id, number: row.attempts + 1, outcome: 'MANUAL_RETRY',
        actorId: actor.sub, operatorReason: reason, startedAt: now, finishedAt: now } });
      await tx.auditLog.create({ data: { module: 'notifications', actorUserId: actor.sub, entityType: 'DELIVERY',
        entityId: row.id, action: 'UPDATE', newValues: { action: 'MANUAL_RETRY', previousState: row.state } } });
      return tx.notificationDelivery.update({ where: { id: row.id }, data: { state: 'RETRY_SCHEDULED', retryCount: 0,
        dueAt: now, attempts: { increment: 1 }, finishedAt: null, failureReason: null },
        select: { id: true, state: true, dueAt: true } });
    });
  }
}
