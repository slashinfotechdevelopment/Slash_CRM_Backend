import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { CommercialMediaService, type Upload } from '../../commercial-documents/services/commercial-media.service';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { SupportAccessService } from './support-access.service';
import { SupportConversationService } from './support-conversation.service';
import { recordSupportEvent } from '../repositories/support-events.repository';
import { SupportLinksService } from './support-links.service';
import { supportPermissions as p } from '../constants/support-permissions.constants';
import { supportLock } from './support-tickets.service';

type Principal = { actor: Actor; ticketId: string } | { authorization: string | undefined };

@Injectable()
export class SupportAttachmentsService {
  constructor(private readonly db: PrismaService, private readonly access: SupportAccessService,
    private readonly links: SupportLinksService, private readonly conversations: SupportConversationService, private readonly media: CommercialMediaService) {}

  private async message(tx: Tx, caller: Principal, messageId: string, write: boolean) {
    const actor = 'actor' in caller ? caller.actor : null;
    const ticket = 'actor' in caller ? await this.access.ticket(tx, caller.actor, caller.ticketId, p.attachment, write) :
      await this.links.tracked(tx, caller.authorization, write);
    const message = await tx.supportMessage.findFirst({ where: { id: messageId, ticketId: ticket.id },
      select: { id: true, authorId: true, visibility: true } });
    if (!message || (message.visibility === 'PRIVATE' && (!actor || !await this.conversations.privateAccess(tx, actor, ticket.id)))) {
      throw new NotFoundException('Ticket message is unavailable.');
    }
    if (write && (message.authorId !== (actor?.sub ?? null) || (message.visibility === 'PUBLIC' && ['CLOSED', 'CANCELLED'].includes(ticket.status)))) {
      throw new ConflictException('This message is unavailable for uploads.');
    }
    return { ticket, actor };
  }

  async upload(caller: Principal, messageId: string, file: Upload | undefined) {
    await this.db.$transaction(tx => this.message(tx, caller, messageId, true));
    if (!file || !/^[A-Za-z0-9][A-Za-z0-9_. -]{0,119}$/.test(file.originalname) || file.originalname.includes('..')) {
      throw new BadRequestException('Choose a document or image with a valid filename.');
    }
    const uploaded = await this.media.prepare(file, 'commercial/support/', 'actor' in caller ? caller.actor.sub : undefined);
    try {
      return await this.db.$transaction(async tx => {
        const { ticket, actor } = await this.message(tx, caller, messageId, true);
        if (await tx.supportAttachment.count({ where: { messageId } }) >= 6) {
          throw new ConflictException('A message can have up to six attachments.');
        }
        const row = await tx.supportAttachment.create({ data: {
          message: { connect: { id: messageId } },
          media: { create: { ...uploaded, uploadedById: actor?.sub } },
        }, select: { id: true, media: { select: { originalName: true, mimeType: true } } } });
        await recordSupportEvent(tx, ticket.id, 'ATTACHMENT_ADDED', actor, { messageId, attachmentId: row.id });
        return row;
      }, supportLock);
    } catch (error) {
      await this.media.discard(uploaded.storageKey);
      throw error;
    }
  }

  async download(caller: Principal, id: string) {
    const media = await this.db.$transaction(async tx => {
      const attachment = await tx.supportAttachment.findUnique({ where: { id }, include: { media: true } });
      if (!attachment) throw new NotFoundException('Verified attachment is unavailable.');
      await this.message(tx, caller, attachment.messageId, false);
      return attachment.media;
    });
    return this.media.download(media);
  }
}
