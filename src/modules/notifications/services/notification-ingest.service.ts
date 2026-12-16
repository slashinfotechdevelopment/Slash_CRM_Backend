import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import type { NotificationChannel, Prisma } from '../../../generated/prisma/client';
import type { Tx } from '../../settings/services/settings-store.service';
import { notifyPolicy, policyLock } from './notification-config.service';
import { contextRecord, supportKinds, type EventRef } from '../repositories/notification-events.repository';
import { NotificationRecipientsService } from './notification-recipients.service';
import { NotificationRecordsService } from './notification-records.service';
import { eventDigest, NotificationRemindersService } from './notification-reminders.service';

const backlogMs = 86_400_000;
const supported = Object.keys(supportKinds) as ('CREATED' | 'ASSIGNED' | 'REASSIGNED' | 'CUSTOMER_REPLIED' |
  'EMPLOYEE_REPLIED' | 'RESOLVED' | 'CLOSED' | 'REOPENED')[];
const transaction = { isolationLevel: 'ReadCommitted', timeout: 30_000 } as const;

@Injectable()
export class NotificationIngestService {
  constructor(private readonly db: PrismaService, private readonly records: NotificationRecordsService,
    private readonly recipients: NotificationRecipientsService, private readonly reminders: NotificationRemindersService) {}

  tick(now = new Date()) {
    return this.db.$transaction(async tx => {
      await policyLock(tx);
      const policy = await notifyPolicy(tx);
      if (!policy.processingEnabled || !policy.activeFrom) return 0;
      const lower = new Date(Math.max(policy.activeFrom.getTime(), now.getTime() - backlogMs));
      await this.reminders.scan(tx, now, lower);
      const ordinary = await tx.notificationEvent.findMany({
        where: { processedAt: null, occurredAt: { gte: lower, lte: now } },
        orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }], take: 30,
      });
      const oldest = policy.supportCursorAt && policy.supportCursorAt > lower ? policy.supportCursorAt : lower;
      const source = await tx.supportEvent.findMany({ where: { kind: { in: supported }, createdAt: { gte: oldest, lte: now },
        OR: [{ createdAt: { gt: oldest } },
          { createdAt: oldest, ...(policy.supportCursorAt?.getTime() === oldest.getTime() && policy.supportCursorId ?
            { id: { gt: policy.supportCursorId } } : {}) }] },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 30,
        select: { id: true, kind: true, ticketId: true, createdAt: true } });
      let count = 0;
      for (const event of ordinary) {
        count += await this.plan(tx, event, now);
        await tx.notificationEvent.update({ where: { id: event.id }, data: { processedAt: now } });
      }
      for (const event of source) count += await this.plan(tx, { id: 'support:' + event.id, kind: supportKinds[event.kind],
        module: 'support', recordId: event.ticketId, sourceId: event.id, occurredAt: event.createdAt, context: null }, now);
      if (source.length) {
        const last = source[source.length - 1];
        await tx.notificationPolicy.update({ where: { id: 1 }, data: { supportCursorAt: last.createdAt, supportCursorId: last.id } });
      }
      return count;
    }, transaction);
  }

  private async plan(tx: Tx, event: EventRef, now: Date) {
    const rules = await tx.notificationRule.findMany({ where: { eventType: event.kind, active: true },
      orderBy: [{ mandatory: 'desc' }, { id: 'asc' }] });
    if (!rules.length || !await this.reminders.current(tx, event)) return 0;
    const record = await this.records.load(tx, event);
    if (!record) return 0;
    const seen = new Set<string>();
    const jobs: Prisma.NotificationDeliveryCreateManyInput[] = [];
    for (const rule of rules) {
      const status = contextRecord(rule.conditions).status;
      if (status && status !== contextRecord(event.context).status) continue;
      const eligible = await this.recipients.resolve(tx, event, record, rule);
      for (const channel of rule.channels as NotificationChannel[]) {
        const templateId = contextRecord(rule.templateIds)[channel];
        const template = typeof templateId === 'string' ? await tx.notificationTemplate.findFirst({
          where: { id: templateId, active: true, channel, eventType: event.kind }, select: { id: true, version: true },
        }) : null;
        if (templateId && !template) continue;
        for (const recipient of eligible) {
          if (channel === 'IN_APP' && recipient.kind !== 'USER') continue;
          const dedupKey = eventDigest([event.id, recipient.kind, recipient.id, channel].join(':'));
          if (seen.has(dedupKey)) continue;
          seen.add(dedupKey);
          jobs.push({ dedupKey, eventId: event.id, eventType: event.kind, module: event.module, recordId: event.recordId,
            sourceId: event.sourceId, eventAt: event.occurredAt, ...(event.context ? { context: event.context } : {}),
            ruleId: rule.id, ruleVersion: rule.version, mandatory: rule.mandatory, channel,
            recipientId: recipient.id, recipientKind: recipient.kind, templateId: template?.id, templateVersion: template?.version,
            state: 'PENDING', dueAt: now });
        }
      }
    }
    return jobs.length ? (await tx.notificationDelivery.createMany({ data: jobs, skipDuplicates: true })).count : 0;
  }
}
