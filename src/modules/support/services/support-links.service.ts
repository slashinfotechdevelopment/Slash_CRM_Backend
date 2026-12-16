import { createHmac, randomBytes } from 'node:crypto';
import { ConflictException, GoneException, Injectable, NotFoundException } from '@nestjs/common';
import { EmailService } from '../../../common/email/email.service';
import { PrismaService } from '../../../database/prisma.service';
import { ClientAccessService } from '../../clients/services/client-access.service';
import { publicOrigin } from '../../commercial-engagement/services/document-links.service';
import { SettingsSecretsService } from '../../settings/services/settings-secrets.service';
import { idText, object, optionalBool } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { SupportAccessService } from './support-access.service';
import { SupportConversationService } from './support-conversation.service';
import { recordSupportEvent } from '../repositories/support-events.repository';
import type { SupportSubmissionDto, SupportTransitionDto } from '../dto/support-input.dto';
import { supportPermissions as p } from '../constants/support-permissions.constants';
import { SupportSettingsService } from './support-settings.service';
import { customerContext, sha, SupportTicketsService, supportLock } from './support-tickets.service';

const expires = (days: number) => new Date(Date.now() + days * 86_400_000);
const linkUrl = (origin: string, tracking: boolean, token: string) =>
  origin + (tracking ? '/support/track#' : '/support/submit#') + token;
const linkFields = { id: true, createdAt: true, expiresAt: true, revokedAt: true, contactId: true } as const;
const publicTicket = { id: true, number: true, status: true, subject: true, description: true, createdAt: true,
  resolvedAt: true, closedAt: true, resolution: true, version: true } as const;

@Injectable()
export class SupportLinksService {
  constructor(private readonly db: PrismaService, private readonly access: SupportAccessService, private readonly clients: ClientAccessService,
    private readonly settings: SupportSettingsService, private readonly tickets: SupportTicketsService, private readonly emails: EmailService,
    private readonly conversation: SupportConversationService, private readonly secrets: SettingsSecretsService) {}

  async issue(actor: Actor, ticketId: string | null, input: unknown) {
    const origin = publicOrigin();
    const body = object(input, ticketId ? ['email'] : ['clientId', 'contactId', 'email']);
    const send = optionalBool(body.email);
    const token = randomBytes(32).toString('base64url');
    const url = linkUrl(origin, !!ticketId, token);
    const result = await this.db.$transaction(async tx => {
      const ticket = ticketId ? await this.access.ticket(tx, actor, ticketId, p.link, true) : null;
      const clientId = ticket ? ticket.clientId : idText(body.clientId);
      if (!clientId || (ticket && ticket.type !== 'CUSTOMER_SUPPORT')) throw new ConflictException('Customer links require Client context.');
      const contactId = ticket ? ticket.contactId : body.contactId ? idText(body.contactId) : null;
      if (!ticket) {
        const grant = await this.access.grant(tx, actor, p.link);
        if (!await tx.client.count({ where: { id: clientId, ...this.clients.where(grant) } })) {
          throw new NotFoundException('Client is unavailable.');
        }
        await this.clients.parent(tx, actor, clientId);
      }
      await customerContext(tx, clientId, contactId);
      const contact = send && contactId ? await tx.clientContact.findUnique({
        where: { id: contactId }, select: { email: true },
      }) : null;
      if (send && !contact?.email) throw new ConflictException('Choose a contact with an email address.');
      const policy = await this.settings.policy(tx);
      const link = await tx.supportCustomerLink.create({
        data: { tokenHash: sha(token), clientId, contactId, ticketId, issuedById: actor.sub,
          expiresAt: expires(ticketId ? policy.trackingDays : policy.submissionDays) }, select: linkFields,
      });
      if (ticketId) await recordSupportEvent(tx, ticketId, 'LINK_CREATED', actor, { linkId: link.id });
      else await this.auditSubmissionLink(tx, actor, link.id, 'CREATE');
      return { link, recipient: contact?.email };
    }, supportLock);
    if (result.recipient) {
      await this.emails.sendEmail(result.recipient, 'Slash CRM support link',
        '<p><a href="' + url + '">Open your support link</a></p>', url, { privateDelivery: true });
    }
    return { ...result.link, url, emailed: !!result.recipient };
  }

  async notificationTrackingUrl(tx: Tx, actor: Actor, ticketId: string, contactId: string) {
    const origin = publicOrigin();
    const ticket = await this.access.ticket(tx, actor, ticketId, p.link, true);
    if (!ticket.clientId || ticket.contactId !== contactId || ticket.type !== 'CUSTOMER_SUPPORT') return null;
    await customerContext(tx, ticket.clientId, contactId);
    const token = this.secrets.supportNotificationToken(ticketId, contactId);
    const tokenHash = sha(token);
    const existing = await tx.supportCustomerLink.findUnique({ where: { tokenHash } });
    if (existing) return existing.ticketId === ticketId && existing.contactId === contactId &&
      existing.clientId === ticket.clientId && !existing.revokedAt && existing.expiresAt > new Date()
      ? linkUrl(origin, true, token) : null;
    // Require an operator to review any existing manual or older tracking capability.
    if (await tx.supportCustomerLink.count({ where: { ticketId } })) return null;
    const policy = await this.settings.policy(tx);
    const link = await tx.supportCustomerLink.create({ data: { tokenHash, clientId: ticket.clientId,
      contactId, ticketId, issuedById: actor.sub, expiresAt: expires(policy.trackingDays) }, select: { id: true } });
    await recordSupportEvent(tx, ticketId, 'LINK_CREATED', actor, { linkId: link.id });
    return linkUrl(origin, true, token);
  }


  list(actor: Actor, ticketId: string) {
    return this.db.$transaction(async tx => {
      await this.access.ticket(tx, actor, ticketId, p.link);
      return tx.supportCustomerLink.findMany({ where: { ticketId }, select: linkFields, orderBy: { createdAt: 'desc' }, take: 100 });
    });
  }

  revoke(actor: Actor, id: string) {
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM support_customer_links WHERE id = ${id} FOR UPDATE`;
      const link = await tx.supportCustomerLink.findUnique({ where: { id } });
      if (!link) throw new NotFoundException('Customer link is unavailable.');
      if (link.ticketId) await this.access.ticket(tx, actor, link.ticketId, p.link, true);
      else {
        const grant = await this.access.grant(tx, actor, p.link);
        await this.clients.parent(tx, actor, link.clientId);
        if (!await tx.client.count({ where: { id: link.clientId, ...this.clients.where(grant) } })) {
          throw new NotFoundException('Customer link is unavailable.');
        }
      }
      if (link.revokedAt) return { id, revokedAt: link.revokedAt };
      const updated = await tx.supportCustomerLink.update({ where: { id }, data: { revokedAt: new Date() }, select: linkFields });
      if (link.ticketId) await recordSupportEvent(tx, link.ticketId, 'LINK_REVOKED', actor, { linkId: id });
      else await this.auditSubmissionLink(tx, actor, id, 'UPDATE');
      return updated;
    }, supportLock);
  }

  async verify(tx: Tx, authorization: string | undefined, tracking: boolean, lock = false) {
    const token = /^Support ([A-Za-z0-9_-]{43})$/.exec(authorization ?? '')?.[1];
    if (!token) throw new NotFoundException('Support link is unavailable.');
    const tokenHash = sha(token);
    if (lock) await tx.$queryRaw`SELECT id FROM support_customer_links WHERE token_hash = ${tokenHash} FOR UPDATE`;
    const link = await tx.supportCustomerLink.findUnique({ where: { tokenHash } });
    if (!link || !!link.ticketId !== tracking) throw new NotFoundException('Support link is unavailable.');
    if (link.revokedAt || link.expiresAt <= new Date()) throw new GoneException('Support link expired or was revoked.');
    await customerContext(tx, link.clientId, link.contactId);
    return { link, token };
  }

  submissionOptions(header?: string) {
    return this.db.$transaction(async tx => {
      await this.verify(tx, header, false);
      const { categories, priorities } = await this.settings.options(tx);
      return { categories, priorities };
    });
  }

  submit(header: string | undefined, body: SupportSubmissionDto) {
    const origin = publicOrigin();
    return this.db.$transaction(async tx => {
      const { link, token } = await this.verify(tx, header, false, true);
      const ticket = await this.tickets.customerSubmit(tx, link.id, link.clientId, link.contactId, body);
      const trackingToken = createHmac('sha256', token).update('slash-support-tracking:' + ticket.id).digest('base64url');
      const tokenHash = sha(trackingToken);
      if (!await tx.supportCustomerLink.count({ where: { tokenHash } })) {
        const policy = await this.settings.policy(tx);
        const tracking = await tx.supportCustomerLink.create({ data: { tokenHash, clientId: link.clientId,
          contactId: link.contactId, ticketId: ticket.id, expiresAt: expires(policy.trackingDays) }, select: { id: true } });
        await recordSupportEvent(tx, ticket.id, 'LINK_CREATED', null, { linkId: tracking.id });
      }
      return { number: ticket.number, trackingUrl: linkUrl(origin, true, trackingToken) };
    }, supportLock);
  }

  async tracked(tx: Tx, header: string | undefined, lock = false) {
    const { link } = await this.verify(tx, header, true, lock);
    const ticketId = link.ticketId!;
    if (lock) await tx.$queryRaw`SELECT id FROM support_tickets WHERE id = ${ticketId} FOR UPDATE`;
    const ticket = await tx.supportTicket.findFirst({ where: { id: ticketId, clientId: link.clientId,
      contactId: link.contactId, type: 'CUSTOMER_SUPPORT' } });
    if (!ticket) throw new NotFoundException('Support link is unavailable.');
    return ticket;
  }

  track(header?: string, page?: string) {
    return this.db.$transaction(async tx => {
      const ticket = await this.tracked(tx, header);
      return { ticket: await tx.supportTicket.findUniqueOrThrow({ where: { id: ticket.id }, select: publicTicket }),
        messages: await this.conversation.list(tx, ticket.id, false, page, undefined, true),
        canReopen: ['RESOLVED', 'CLOSED'].includes(ticket.status) && await this.tickets.canReopen(tx, ticket) };
    });
  }

  reply(header: string | undefined, body: string) {
    return this.db.$transaction(async tx =>
      this.conversation.append(tx, null, await this.tracked(tx, header, true), body), supportLock);
  }

  transition(header: string | undefined, body: SupportTransitionDto) {
    return this.db.$transaction(async tx => {
      const ticket = await this.tracked(tx, header, true);
      if (body.status !== 'CLOSED' && !(body.status === 'REOPENED' && await this.tickets.canReopen(tx, ticket))) {
        throw new ConflictException('This customer ticket action is unavailable.');
      }
      const changed = await this.tickets.applyStatus(tx, null, ticket, body);
      return { status: changed.status, version: changed.version };
    }, supportLock);
  }

  private auditSubmissionLink(tx: Tx, actor: Actor, id: string, action: 'CREATE' | 'UPDATE') {
    return tx.auditLog.create({ data: { module: 'support', actorUserId: actor.sub, entityId: id,
      entityType: 'SUPPORT_SUBMISSION_LINK', action } });
  }
}
