import { createHash, randomBytes } from 'node:crypto';
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { ClientAccessService } from '../../clients/services/client-access.service';
import { DocumentNumberingService } from '../../settings/documents/services/document-numbering.service';
import { SettingsStoreService, type Actor, type Tx } from '../../settings/services/settings-store.service';
import { SupportAccessService, ticketSelection } from './support-access.service';
import { recordSupportEvent } from '../repositories/support-events.repository';
import type { CreateSupportTicketDto, SupportAssignDto, SupportSubmissionDto, SupportTransitionDto } from '../dto/support-input.dto';
import { transition, withinReopeningWindow } from '../utils/support-lifecycle.util';
import { supportPermissions as p } from '../constants/support-permissions.constants';

const employee = { status: 'ACTIVE', deletedAt: null, authenticationRetiredAt: null,
  userType: { code: 'EMPLOYEE', status: 'ACTIVE' }, employeeProfile: { isNot: null } } as const;
export const sha = (value: string) => createHash('sha256').update(value).digest('hex');
export const supportLock = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted };

export async function customerContext(tx: Tx, clientId: string, contactId?: string | null) {
  const active = { status: 'ACTIVE', deletedAt: null } as const;
  if (!await tx.client.count({ where: { id: clientId, ...active } }) ||
      (contactId && !await tx.clientContact.count({ where: { id: contactId, clientId, ...active } }))) {
    throw new NotFoundException('Client or contact is unavailable.');
  }
}

@Injectable()
export class SupportTicketsService {
  constructor(private readonly db: PrismaService, private readonly access: SupportAccessService,
    private readonly clients: ClientAccessService, private readonly settings: SettingsStoreService,
    private readonly numbering: DocumentNumberingService) {}

  async create(actor: Actor, body: CreateSupportTicketDto) {
    return this.db.$transaction(async tx => {
      const grant = await this.access.grant(tx, actor, p.create);
      if (!grant.scopes.some(scope => scope === 'ALL' || scope === 'OWN')) {
        throw new ForbiddenException('Ticket creation requires own or all access.');
      }
      if (body.clientId) await this.clients.parent(tx, actor, body.clientId);
      if (body.requesterId && body.requesterId !== actor.sub &&
          (!grant.scopes.includes('ALL') || !await tx.user.count({ where: { id: body.requesterId, ...employee } }))) {
        throw new ForbiddenException('Requester is unavailable.');
      }
      if (body.departmentId || body.assigneeId) await this.access.destination(tx, actor, body.departmentId ?? null, body.assigneeId ?? null);
      return this.insert(tx, actor, body, actor.sub);
    }, supportLock);
  }

  async customerSubmit(tx: Tx, linkId: string, clientId: string, contactId: string | null, body: SupportSubmissionDto) {
    return this.insert(tx, null, { ...body, clientId, contactId: contactId ?? undefined,
      type: 'CUSTOMER_SUPPORT', source: 'WEB' }, linkId);
  }

  private async insert(tx: Tx, actor: Actor | null, body: CreateSupportTicketDto, namespace: string) {
    const requestKey = sha(namespace + ':' + body.requestKey);
    const requestHash = sha(JSON.stringify([
      body.subject, body.description, body.requesterName, body.type, body.source, body.clientId,
      body.contactId, body.requesterId, body.categoryId, body.subcategoryId, body.priorityId, body.departmentId, body.assigneeId,
    ]));
    await this.settings.lockInstallation(tx);
    const previous = await tx.supportTicket.findUnique({
      where: { requestKey }, select: { ...ticketSelection, requestHash: true },
    });
    if (previous) {
      const { requestHash: saved, ...ticket } = previous;
      if (saved !== requestHash) throw new ConflictException('This submission key already has different ticket data.');
      return ticket;
    }
    if (body.type === 'CUSTOMER_SUPPORT') {
      if (!body.clientId || body.requesterId) throw new ConflictException('Customer support requires Client context.');
      await customerContext(tx, body.clientId, body.contactId);
    } else if ((body.contactId && !body.clientId) || !actor) {
      throw new ConflictException('Choose an employee requester for internal support.');
    }
    if (body.type === 'INTERNAL_SUPPORT' && body.clientId) await customerContext(tx, body.clientId, body.contactId);
    await this.checkConfiguration(tx, body);
    const id = randomBytes(15).toString('hex');
    const now = new Date();
    const { number } = await this.numbering.allocate(tx, 'TICKET', 'ticket-' + id, now);
    const ticket = await tx.supportTicket.create({
      data: { id, number, requestKey, requestHash, createdById: actor?.sub,
        requesterId: body.type === 'INTERNAL_SUPPORT' ? body.requesterId ?? actor?.sub : null,
        requesterName: body.requesterName, subject: body.subject, description: body.description,
        clientId: body.clientId, contactId: body.contactId, type: body.type, source: body.source,
        categoryId: body.categoryId, subcategoryId: body.subcategoryId, priorityId: body.priorityId,
        departmentId: body.departmentId, assigneeId: body.assigneeId, status: body.departmentId ? 'ASSIGNED' : 'OPEN',
        createdAt: now, cycleStartedAt: now },
      select: ticketSelection,
    });
    await recordSupportEvent(tx, id, 'CREATED', actor, { type: body.type, source: body.source });
    if (body.departmentId) await recordSupportEvent(tx, id, 'ASSIGNED', actor, {
      from: 'OPEN', to: 'ASSIGNED', previousDepartmentId: null, previousAssigneeId: null,
      departmentId: body.departmentId, assigneeId: body.assigneeId ?? null, reason: 'Initial assignment when creating the ticket',
    });
    return ticket;
  }

  private async checkConfiguration(tx: Tx, body: SupportSubmissionDto) {
    const [category, subcategory, priority] = await Promise.all([
      tx.supportCategory.count({ where: { id: body.categoryId, active: true, parentId: null } }),
      body.subcategoryId ? tx.supportCategory.count({ where: {
        id: body.subcategoryId, active: true, parentId: body.categoryId,
      } }) : 1,
      tx.supportPriority.count({ where: { id: body.priorityId, active: true } }),
    ]);
    if (!category || !subcategory || !priority) throw new ConflictException('Select active ticket categories and priority.');
  }

  assign(actor: Actor, id: string, body: SupportAssignDto) {
    return this.db.$transaction(async tx => {
      const ticket = await this.access.ticket(tx, actor, id, p.assign, true);
      this.version(ticket.version, body.version);
      if (['CLOSED', 'CANCELLED'].includes(ticket.status)) throw new ConflictException('This ticket is no longer assignable.');
      await this.access.destination(tx, actor, body.departmentId, body.assigneeId);
      if (ticket.departmentId === body.departmentId && ticket.assigneeId === body.assigneeId) {
        throw new ConflictException('Choose a different assignment.');
      }
      const hasAssignment = Boolean(body.departmentId || body.assigneeId);
      const status = ['OPEN', 'ASSIGNED'].includes(ticket.status)
        ? (hasAssignment ? 'ASSIGNED' : 'OPEN') : ticket.status;
      const saved = await tx.supportTicket.update({ where: { id }, data: {
        departmentId: body.departmentId, assigneeId: body.assigneeId, status, version: { increment: 1 },
      }, select: ticketSelection });
      await recordSupportEvent(tx, id, ticket.departmentId || ticket.assigneeId ? 'REASSIGNED' : 'ASSIGNED', actor, {
        from: ticket.status, to: saved.status, previousDepartmentId: ticket.departmentId,
        previousAssigneeId: ticket.assigneeId, departmentId: body.departmentId, assigneeId: body.assigneeId, reason: body.reason,
      });
      return saved;
    }, supportLock);
  }

  changeStatus(actor: Actor, id: string, body: SupportTransitionDto) {
    return this.db.$transaction(async tx => {
      const ticket = await this.access.ticket(tx, actor, id, p.lifecycle, true);
      if (body.status === 'REOPENED' && !await this.canReopen(tx, ticket)) {
        await this.access.ticket(tx, actor, id, p.reopenOverride);
      }
      return this.applyStatus(tx, actor, ticket, body);
    }, supportLock);
  }

  async canReopen(tx: Tx, ticket: { closedAt: Date | null; resolvedAt: Date | null }) {
    const policy = await tx.supportPolicy.findUnique({ where: { id: 1 } });
    return withinReopeningWindow(ticket.closedAt, ticket.resolvedAt, policy?.reopeningDays ?? 7, new Date());
  }

  async applyStatus(tx: Tx, actor: Actor | null, ticket: Prisma.SupportTicketGetPayload<object>, body: SupportTransitionDto) {
    this.version(ticket.version, body.version);
    transition(ticket.status, body.status, body.reason);
    const now = new Date();
    const data: Prisma.SupportTicketUpdateInput = { status: body.status, version: { increment: 1 } };
    let event: 'STATUS_CHANGED' | 'RESOLVED' | 'CLOSED' | 'REOPENED' = 'STATUS_CHANGED';
    let elapsed: bigint | undefined;
    if (body.status === 'RESOLVED') {
      Object.assign(data, { resolvedAt: now, resolution: body.reason, closedAt: null });
      event = 'RESOLVED';
      elapsed = BigInt(now.valueOf() - ticket.cycleStartedAt.valueOf());
    } else if (body.status === 'CLOSED') {
      data.closedAt = now;
      event = 'CLOSED';
    } else if (body.status === 'REOPENED') {
      Object.assign(data, { resolvedAt: null, closedAt: null, resolution: null, cycleStartedAt: now });
      event = 'REOPENED';
    }
    const changed = await tx.supportTicket.update({ where: { id: ticket.id }, data, select: ticketSelection });
    await recordSupportEvent(tx, ticket.id, event, actor, {
      from: ticket.status, to: body.status, reason: body.reason ?? null,
      previousResolvedAt: ticket.resolvedAt?.toISOString() ?? null,
      previousClosedAt: ticket.closedAt?.toISOString() ?? null,
      customerConfirmed: body.status === 'CLOSED' && actor === null,
    }, elapsed);
    return changed;
  }

  private version(current: number, expected: number) {
    if (current !== expected) throw new ConflictException('The ticket has changed. Refresh and retry.');
  }
}
