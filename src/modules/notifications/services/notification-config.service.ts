import { notificationModuleLabel } from '../utils/notification-wording.util';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import type { Prisma } from '../../../generated/prisma/client';
import { CatalogAccessService } from '../../catalog/services/catalog-access.service';
import { idText, integer, object } from '../../settings/utils/settings-input.util';
import { SettingsStoreService, type Actor, type Tx } from '../../settings/services/settings-store.service';
import { channels, bool, headerControl, permission as p, reminderInput, ruleInput, strategies, templateInput, templateVariables } from '../utils/notification-config-input.util';
import { NotificationEmailService } from './notification-email.service';
import { allowedConditions, eventLabel, eventTypes, modules, reminders } from '../repositories/notification-events.repository';

export const baselinePolicy = {
  id: 1, processingEnabled: false, emailEnabled: false, inAppEnabled: true,
  retentionEnabled: false, retentionDays: 90, maxAttempts: 3, pollSeconds: 30, activeFrom: null,
  supportCursorAt: null, supportCursorId: null, version: 1,
} as const;

export const workerEnabled = () => process.env.SLASH_NOTIFICATIONS_WORKER === '1';
export const externalEnabled = () => process.env.SLASH_NOTIFICATIONS_EMAIL === '1';

export async function notifyPolicy(tx: Tx) {
  return await tx.notificationPolicy.findUnique({ where: { id: 1 } }) ?? baselinePolicy;
}
export function policyLock(tx: Tx) { return tx.$queryRaw`SELECT id FROM notification_policy WHERE id=1 FOR UPDATE`; }

export function renderTemplate(template: { subject: string; message: string }, values: Record<string, string>) {
  const render = (text: string) => text.replace(/\{\{([a-z]+)\}\}/g, (_, key: string) => values[key] ?? '');
  return { subject: render(template.subject).split('').map(character => headerControl(character) ? ' ' : character).join('').slice(0, 180), message: render(template.message) };
}

export function defaultTemplate(kind: string) {
  return { subject: eventLabel(kind), message: 'There is an update for {{reference}} in {{company}}. Open the record to see the details.' };
}

const audit = (tx: Tx, actor: Actor, type: string, id: string, version: number) => tx.auditLog.create({
  data: { module: 'notifications', actorUserId: actor.sub, entityType: type, entityId: id,
    action: version === 1 ? 'CREATE' : 'UPDATE', newValues: { version } },
});

async function revision(tx: Tx, actor: Actor, entityKind: string, entityId: string, version: number, configuration: Prisma.InputJsonObject) {
  await tx.notificationConfigRevision.create({ data: { entityKind, entityId, version, configuration, actorId: actor.sub } });
  await audit(tx, actor, entityKind, entityId, version);
}

const grantActive = { status: 'ACTIVE', deletedAt: null } as const;

@Injectable()
export class NotificationConfigService {
  constructor(private readonly db: PrismaService, private readonly settings: SettingsStoreService, private readonly grants: CatalogAccessService, private readonly email: NotificationEmailService) {}

  metadata(actor: Actor) {
    return this.settings.read(actor, p.admin, async tx => ({
      events: eventTypes.map(id => ({ id, name: eventLabel(id) })), reminderEvents: reminders, channels, strategies, conditions: allowedConditions,
      users: await tx.user.findMany({ where: { ...grantActive, authenticationRetiredAt: null,
        userType: { code: { in: ['EMPLOYEE', 'SUPER_ADMIN'] }, status: 'ACTIVE' } }, select: { id: true, name: true },
      orderBy: { name: 'asc' }, take: 200 }),
      roles: await tx.role.findMany({ where: grantActive, select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 200 }),
    }));
  }

  overview(actor: Actor) {
    return this.settings.read(actor, p.admin, async tx => ({
      counts: await tx.notificationDelivery.groupBy({ by: ['state'], where: { purgedAt: null }, _count: { _all: true } }),
      rules: await tx.notificationRule.count(), templates: await tx.notificationTemplate.count(),
      policy: { ...await notifyPolicy(tx), workerAllowed: workerEnabled(), externalAllowed: externalEnabled(), smtpConfigured: this.email.available() },
    }));
  }

  changePolicy(actor: Actor, input: unknown, retention = false) {
    const row = object(input, retention ? ['retentionEnabled', 'retentionDays', 'version'] :
      ['processingEnabled', 'emailEnabled', 'inAppEnabled', 'maxAttempts', 'pollSeconds', 'version']);
    return this.settings.write(actor, retention ? p.retention : p.channels, async tx => {
      await policyLock(tx);
      const current = await notifyPolicy(tx);
      if (row.version !== current.version) throw new ConflictException('Reload the notification settings before saving.');
      const data: Prisma.NotificationPolicyUpdateInput = retention ? {
        retentionEnabled: bool(row.retentionEnabled, 'retention activation'),
        retentionDays: integer(row.retentionDays, 'retention days', 7, 3650),
      } : {
        processingEnabled: bool(row.processingEnabled, 'processing activation'),
        emailEnabled: bool(row.emailEnabled, 'email activation'), inAppEnabled: bool(row.inAppEnabled, 'in-app activation'),
        maxAttempts: integer(row.maxAttempts, 'retry limit', 1, 8),
        pollSeconds: integer(row.pollSeconds, 'poll seconds', 15, 300),
        activeFrom: row.processingEnabled === true && !current.activeFrom ? new Date() : undefined,
      };
      const saved = await tx.notificationPolicy.update({ where: { id: 1 }, data: { ...data, version: { increment: 1 } } });
      await audit(tx, actor, 'POLICY', '1', saved.version);
      return { ...saved, workerAllowed: workerEnabled(), externalAllowed: externalEnabled(), smtpConfigured: this.email.available() };
    });
  }

  policies(actor: Actor, retention = false) {
    return this.settings.read(actor, retention ? p.retention : p.channels, async tx => ({
      ...await notifyPolicy(tx), workerAllowed: workerEnabled(), externalAllowed: externalEnabled(), smtpConfigured: this.email.available(),
    }));
  }

  rules(actor: Actor) {
    return this.settings.read(actor, p.rules, tx => tx.notificationRule.findMany({ orderBy: { name: 'asc' } }));
  }

  saveRule(actor: Actor, key: string, input: unknown) {
    const { version, ...data } = ruleInput(input);
    return this.settings.write(actor, p.rules, async tx => {
      const id = key === 'new' ? null : idText(key);
      if (id) await tx.$queryRaw`SELECT id FROM notification_rules WHERE id=${id} FOR UPDATE`;
      const current = id ? await tx.notificationRule.findUnique({ where: { id } }) : null;
      this.checkRevision(id, current, version);
      for (const entry of data.recipients) {
        if (entry.strategy === 'SPECIFIC' && !await tx.user.count({
          where: { id: entry.id, ...grantActive, authenticationRetiredAt: null, userType: { code: { in: ['EMPLOYEE','SUPER_ADMIN'] } } },
        })) throw new NotFoundException('Employee is unavailable.');
        if (entry.strategy === 'ROLE' && !await tx.role.count({ where: { id: entry.id, ...grantActive } })) {
          throw new NotFoundException('Role is unavailable.');
        }
      }
      for (const [channel, templateId] of Object.entries(data.templateIds)) {
        if (!await tx.notificationTemplate.count({ where: { id: templateId, eventType: data.eventType,
          channel: channel as typeof channels[number], active: true } })) throw new ConflictException('Select an active matching template.');
      }
      const next = version + 1;
      const saved = id ? await tx.notificationRule.update({ where: { id }, data: { ...data, version: next } }) :
        await tx.notificationRule.create({ data });
      await revision(tx, actor, 'RULE', saved.id, next, data);
      return saved;
    });
  }

  templates(actor: Actor) {
    return this.settings.read(actor, p.templates, async tx => ({
      items: await tx.notificationTemplate.findMany({ orderBy: { name: 'asc' } }),
      defaults: eventTypes.map(kind => ({ kind, ...defaultTemplate(kind) })),
    }));
  }

  saveTemplate(actor: Actor, key: string, input: unknown) {
    const { version, ...data } = templateInput(input);
    return this.settings.write(actor, p.templates, async tx => {
      const id = key === 'new' ? null : idText(key);
      if (id) await tx.$queryRaw`SELECT id FROM notification_templates WHERE id=${id} FOR UPDATE`;
      const current = id ? await tx.notificationTemplate.findUnique({ where: { id } }) : null;
      this.checkRevision(id, current, version);
      if (current && (current.channel !== data.channel || current.eventType !== data.eventType)) {
        throw new ConflictException('Create a template for a different event or channel.');
      }
      const saved = id ? await tx.notificationTemplate.update({ where: { id }, data: { ...data, version: version + 1 } }) :
        await tx.notificationTemplate.create({ data });
      await revision(tx, actor, 'TEMPLATE', saved.id, saved.version, data);
      return saved;
    });
  }

  preview(actor: Actor, input: unknown) {
    const { eventType, channel, subject, message } = templateInput(input);
    return this.settings.read(actor, p.templates, async () => ({
      ...renderTemplate({ subject, message }, { event: eventLabel(eventType), module: notificationModuleLabel(eventType.split('.')[0]),
        company: 'Example Company', reference: 'Example record', link: 'https://example.invalid/preview' }),
      variables: templateVariables(eventType, channel),
    }));
  }

  reminderRules(actor: Actor) {
    return this.settings.read(actor, p.reminders, tx => tx.notificationReminder.findMany({ orderBy: { eventType: 'asc' } }));
  }

  saveReminder(actor: Actor, key: string, input: unknown) {
    const { version, ...data } = reminderInput(input);
    return this.settings.write(actor, p.reminders, async tx => {
      await policyLock(tx);
      const id = key === 'new' ? null : idText(key);
      const current = id ? await tx.notificationReminder.findUnique({ where: { id } }) : null;
      this.checkRevision(id, current, version);
      const lastScanAt = new Date();
      const saved = id ? await tx.notificationReminder.update({ where: { id }, data: { ...data, version: version + 1, lastScanAt } }) :
        await tx.notificationReminder.create({ data: { ...data, lastScanAt } });
      await revision(tx, actor, 'REMINDER', saved.id, saved.version, data);
      return saved;
    });
  }

  preferences(actor: Actor) {
    return this.db.$transaction(async tx => {
      await this.grants.resolve(tx, actor, p.preferences, 'execution');
      return { modules, channels, choices: await tx.notificationPreference.findMany({ where: { userId: actor.sub } }) };
    });
  }

  savePreference(actor: Actor, input: unknown) {
    const body = object(input, ['module', 'channel', 'enabled']);
    if (!modules.includes(String(body.module)) || !channels.includes(body.channel as typeof channels[number])) {
      throw new ConflictException('Choose a supported notification category and channel.');
    }
    const channel = body.channel as typeof channels[number], module = String(body.module), enabled = bool(body.enabled, 'preference');
    return this.db.$transaction(async tx => {
      await this.grants.resolve(tx, actor, p.preferences, 'execution');
      const saved = await tx.notificationPreference.upsert({ where: { userId_module_channel: { userId: actor.sub, module, channel } },
        create: { userId: actor.sub, module, channel, enabled }, update: { enabled } });
      await tx.auditLog.create({ data: { module: 'notifications', actorUserId: actor.sub, entityType: 'PREFERENCE',
        entityId: actor.sub, action: 'UPDATE', newValues: { module, channel, enabled } } });
      return saved;
    });
  }

  private checkRevision(id: string | null, current: { version: number } | null, version: number) {
    if (id && !current) throw new NotFoundException('Configuration record is unavailable.');
    if ((current?.version ?? 0) !== version) throw new ConflictException('Reload the configuration before saving.');
  }
}
