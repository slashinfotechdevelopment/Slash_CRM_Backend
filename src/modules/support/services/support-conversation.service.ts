import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma, SupportTicket } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { pageNumbers } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { SupportAccessService } from './support-access.service';
import { recordSupportEvent } from '../repositories/support-events.repository';
import { supportPermissions as p } from '../constants/support-permissions.constants';
import { supportLock } from './support-tickets.service';

const files = { media: { visibility: 'PRIVATE', status: 'ACTIVE', scanStatus: 'CLEAN', deletedAt: null } } as const;

@Injectable()
export class SupportConversationService {
  constructor(private readonly db: PrismaService, private readonly access: SupportAccessService) {}

  async privateAccess(tx: Tx, actor: Actor, id: string) {
    try {
      const scoped = await this.access.where(tx, actor, p.note);
      return Boolean(await tx.supportTicket.count({ where: { id, ...scoped } }));
    } catch (error) {
      if (error instanceof ForbiddenException) return false;
      throw error;
    }
  }

  history(actor: Actor, id: string, page?: string, limit?: string) {
    return this.db.$transaction(async tx => {
      await this.access.ticket(tx, actor, id);
      return this.list(tx, id, await this.privateAccess(tx, actor, id), page, limit);
    });
  }

  async list(tx: Tx, id: string, includePrivate: boolean, pageValue?: string, limitValue?: string, publicView = false) {
    const { page, size: limit, skip } = pageNumbers(pageValue, limitValue);
    const where: Prisma.SupportMessageWhereInput = { ticketId: id, visibility: includePrivate ? undefined : 'PUBLIC' };
    const items = await tx.supportMessage.findMany({
      where, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: limit, skip,
      select: { id: true, body: true, visibility: true, createdAt: true,
        author: { select: { ...(publicView ? {} : { id: true }), name: true } },
        attachments: { where: files, select: { id: true, media: { select: { originalName: true, mimeType: true } } } } },
    });
    return { items, page, limit, total: await tx.supportMessage.count({ where }) };
  }

  write(actor: Actor, id: string, body: string, privateNote: boolean) {
    return this.db.$transaction(async tx => {
      const ticket = await this.access.ticket(tx, actor, id, privateNote ? p.note : p.reply, true);
      return this.append(tx, actor, ticket, body, privateNote);
    }, supportLock);
  }

  async append(tx: Tx, actor: Actor | null, ticket: SupportTicket, body: string, privateNote = false) {
    if (!privateNote && (ticket.status === 'CLOSED' || ticket.status === 'CANCELLED')) {
      throw new ConflictException('This ticket is closed to replies.');
    }
    const at = new Date();
    const message = await tx.supportMessage.create({ data: { ticketId: ticket.id,
      authorId: actor?.sub, visibility: privateNote ? 'PRIVATE' : 'PUBLIC', body, createdAt: at }, select: { id: true, createdAt: true } });
    const first = actor && !privateNote && !ticket.firstResponseAt && actor.sub !== ticket.requesterId;
    if (first) {
      await tx.supportTicket.update({ where: { id: ticket.id }, data: { firstResponseAt: at } });
    }
    const event = privateNote ? 'PRIVATE_NOTE_ADDED' : actor ? 'EMPLOYEE_REPLIED' : 'CUSTOMER_REPLIED';
    await recordSupportEvent(tx, ticket.id, event, actor, { messageId: message.id }, first ? BigInt(at.valueOf() - ticket.createdAt.valueOf()) : undefined);
    return message;
  }
}
