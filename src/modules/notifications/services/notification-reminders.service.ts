import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { NotificationReminder } from '../../../generated/prisma/client';
import type { Tx } from '../../settings/services/settings-store.service';
import { contextRecord, type EventRef } from '../repositories/notification-events.repository';
import { NotificationReminderSourcesService } from './notification-reminder-sources.service';

const minute = 60_000;
const lookback = 15 * minute;
export const eventDigest = (value: string) => createHash('sha256').update(value).digest('hex');
const shiftFor = (rule: NotificationReminder, ordinal: number) =>
  (rule.mode === 'BEFORE' ? -rule.offsetMinutes : rule.offsetMinutes + ordinal * rule.intervalMinutes) * minute;

@Injectable()
export class NotificationRemindersService {
  constructor(private readonly sources: NotificationReminderSourcesService) {}

  async scan(tx: Tx, now: Date, activeFrom: Date) {
    const rules = await tx.notificationReminder.findMany({ where: { active: true }, orderBy: { id: 'asc' } });
    if (!rules.length) return;
    const timezone = await this.sources.timezone(tx);
    for (const rule of rules) {
      const start = new Date(Math.max(rule.lastScanAt?.getTime() ?? now.getTime() - minute, now.getTime() - lookback, activeFrom.getTime()));
      if (start >= now) continue;
      let caughtUp = true;
      for (let ordinal = 0; ordinal < rule.maximum; ordinal++) {
        caughtUp = await this.occurrences(tx, rule, ordinal, start, now, timezone) && caughtUp;
      }
      if (caughtUp) await tx.notificationReminder.update({ where: { id: rule.id }, data: { lastScanAt: now } });
    }
  }

  private async occurrences(tx: Tx, rule: NotificationReminder, ordinal: number, start: Date, now: Date, timezone: string) {
    const shift = shiftFor(rule, ordinal);
    const upper = new Date(now.getTime() - shift);
    let lower = new Date(start.getTime() - shift), sourceId = '~';
    for (let batch = 0; batch < 10; batch++) {
      const rows = await this.sources.between(tx, rule.eventType, timezone, lower, upper, sourceId);
      if (!rows.length) return true;
      const eligible = rows.filter(row => row.eligible).map(row => ({
        id: eventDigest([rule.id, rule.version, ordinal, row.sourceId, row.anchor.toISOString()].join(':')),
        kind: rule.eventType, module: rule.eventType.split('.')[0], recordId: row.recordId,
        sourceId: row.sourceId, occurredAt: new Date(row.anchor.getTime() + shift),
        context: { reminderId: rule.id, version: rule.version, anchor: row.anchor.toISOString(), ordinal },
      }));
      if (eligible.length) await tx.notificationEvent.createMany({ data: eligible, skipDuplicates: true });
      if (rows.length < 100) return true;
      const last = rows[rows.length - 1];
      lower = last.anchor;
      sourceId = last.sourceId;
    }
    return false;
  }

  async current(tx: Tx, event: EventRef) {
    const data = contextRecord(event.context);
    if (!data.reminderId) return true;
    if (typeof data.reminderId !== 'string' || typeof data.anchor !== 'string' || !event.sourceId) return false;
    const rule = await tx.notificationReminder.findUnique({ where: { id: data.reminderId } });
    if (!rule?.active || rule.version !== data.version || event.kind !== rule.eventType) return false;
    const anchor = await this.sources.current(tx, event.kind, event.recordId, event.sourceId, await this.sources.timezone(tx));
    return anchor?.toISOString() === data.anchor;
  }
}
