import { notificationModuleLabel } from '../utils/notification-wording.util';
import { HttpException, Injectable } from '@nestjs/common';
import type { NotificationDelivery } from '../../../generated/prisma/client';
import { publicOrigin } from '../../commercial-engagement/services/document-links.service';
import type { Tx } from '../../settings/services/settings-store.service';
import { SupportLinksService } from '../../support/services/support-links.service';
import { defaultTemplate, renderTemplate } from '../services/notification-config.service';
import { eventLabel } from '../repositories/notification-events.repository';
import type { ChannelEnvelope } from '../services/notification-email.service';
import { NotificationRecipientsService } from '../services/notification-recipients.service';
import type { RecordContext } from '../services/notification-records.service';

const publicKinds = ['support.created', 'support.public_reply', 'support.resolved', 'support.closed', 'support.reopened'];
function internalUrl(path: string) {
  try {
    const base = new URL(process.env.SLASH_NOTIFICATIONS_INTERNAL_ORIGIN ?? '');
    if (!path.startsWith('/') || path.startsWith('//') || base.username || base.password || base.pathname !== '/' ||
      base.search || base.hash || !(base.protocol === 'https:' || base.protocol === 'http:' &&
      ['localhost','127.0.0.1','[::1]'].includes(base.hostname))) return '';
    return base.origin + path;
  } catch { return ''; }
}

@Injectable()
export class NotificationEnvelope {
  constructor(private readonly recipients: NotificationRecipientsService, private readonly support: SupportLinksService) {}

  private async template(tx: Tx, delivery: NotificationDelivery) {
    if (!delivery.templateId || !delivery.templateVersion) return defaultTemplate(delivery.eventType);
    const revision = await tx.notificationConfigRevision.findUnique({ where: { entityKind_entityId_version: {
      entityKind: 'TEMPLATE', entityId: delivery.templateId, version: delivery.templateVersion,
    } } });
    const value = revision?.configuration;
    if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.subject !== 'string' ||
      typeof value.message !== 'string') return null;
    return { subject: value.subject, message: value.message };
  }

  private async company(tx: Tx) {
    const organization = await tx.organizationProfile.findUnique({ where: { id: 1 }, select: { displayName: true, legalName: true } });
    return organization?.displayName || organization?.legalName || 'Slash CRM';
  }

  async inApp(tx: Tx, delivery: NotificationDelivery, context: RecordContext) {
    const template = await this.template(tx, delivery);
    if (!template) return null;
    return renderTemplate(template, { company: await this.company(tx), event: eventLabel(delivery.eventType),
      module: notificationModuleLabel(delivery.module), reference: 'a CRM record', link: context.path });
  }

  async email(tx: Tx, delivery: NotificationDelivery, context: RecordContext): Promise<ChannelEnvelope | null> {
    const template = await this.template(tx, delivery);
    if (!template) return null;
    let address: string | null | undefined, link = '', reference = 'a CRM record';
    if (delivery.recipientKind === 'CONTACT') {
      if (!publicKinds.includes(delivery.eventType)) return null;
      const rule = await tx.notificationConfigRevision.findUnique({ where: { entityKind_entityId_version: {
        entityKind: 'RULE', entityId: delivery.ruleId, version: delivery.ruleVersion,
      } }, select: { actorId: true } });
      if (!rule) return null;
      const actor = await this.recipients.actor(tx, rule.actorId);
      if (!actor || context.contactId !== delivery.recipientId || !context.clientId) return null;
      const contact = await tx.clientContact.findFirst({ where: { id: delivery.recipientId, clientId: context.clientId,
        status: 'ACTIVE', deletedAt: null }, select: { email: true } });
      if (!contact?.email) return null;
      address = contact.email;
      try {
        publicOrigin();
        link = await this.support.notificationTrackingUrl(tx, actor, context.id, delivery.recipientId) ?? '';
      } catch (error) { if (error instanceof HttpException) return null; throw error; }
      if (!link) return null;
      reference = 'your support request';
    } else if (delivery.recipientKind === 'PARTICIPANT') {
      const participant = await tx.trainingParticipant.findUnique({ where: { id: delivery.recipientId }, select: { email: true } });
      address = participant?.email;
      reference = 'your training enrollment';
    } else {
      const user = await tx.user.findUnique({ where: { id: delivery.recipientId }, select: { email: true, emailVerifiedAt: true } });
      if (!user?.emailVerifiedAt) return null;
      address = user.email;
      link = internalUrl(context.path);
    }
    if (!address || (!link && /\{\{link\}\}/.test(template.subject + template.message))) return null;
    const company = await this.company(tx);
    const text = renderTemplate(template, { company, event: eventLabel(delivery.eventType),
      module: notificationModuleLabel(delivery.module), reference, link: delivery.recipientKind === 'CONTACT' ? '' : link });
    const content = company + '\n\n' + text.message + (link && !text.message.includes(link) ? '\n\n' + link : '');
    return { address, subject: text.subject, content };
  }
}
