import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { CatalogAccessService, type CatalogGrant } from '../../catalog/services/catalog-access.service';
import { ClientAccessService, employeeFilter } from '../../clients/services/client-access.service';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { supportPermissions as p } from '../constants/support-permissions.constants';

export const ticketSelection = {
  id: true, number: true, type: true, source: true, status: true, subject: true, description: true,
  requesterName: true, requesterId: true, createdById: true, createdAt: true, resolvedAt: true,
  closedAt: true, firstResponseAt: true, resolution: true, version: true,
  client: { select: { id: true, displayName: true } },
  contact: { select: { id: true, name: true } },
  department: { select: { id: true, name: true } },
  assignee: { select: { id: true, name: true } },
  category: { select: { id: true, name: true, color: true } },
  subcategory: { select: { id: true, name: true, color: true } },
  priority: { select: { id: true, name: true, color: true } },
} satisfies Prisma.SupportTicketSelect;

@Injectable()
export class SupportAccessService {
  constructor(private readonly grants: CatalogAccessService, private readonly clients: ClientAccessService) {}

  grant(tx: Tx, actor: Actor, code: string) {
    return this.grants.resolve(tx, actor, code, 'execution');
  }

  scope(grant: CatalogGrant): Prisma.SupportTicketWhereInput {
    if (grant.scopes.includes('ALL')) return {};
    const OR: Prisma.SupportTicketWhereInput[] = [];
    if (grant.scopes.includes('OWN')) OR.push({ createdById: grant.actorId }, { requesterId: grant.actorId });
    if (grant.scopes.includes('ASSIGNED')) OR.push({ assigneeId: grant.actorId });
    if (grant.scopes.includes('DEPARTMENT')) OR.push({ departmentId: { in: grant.departmentIds } });
    return { OR };
  }

  async where(tx: Tx, actor: Actor, permission: string = p.view): Promise<Prisma.SupportTicketWhereInput> {
    let clientScope: Prisma.SupportTicketWhereInput = { clientId: null };
    try {
      const clients = this.clients.where(await this.clients.grant(tx, actor, 'clients.view'));
      if (clients.OR?.length !== 0) {
        clientScope = { OR: [{ clientId: null }, { client: { is: { AND: [clients, { deletedAt: null }] } } }] };
      }
    } catch (error) {
      if (!(error instanceof ForbiddenException)) throw error;
    }
    const scopes = await Promise.all([...new Set([p.view, permission])].map(code => this.grant(tx, actor, code)));
    return { AND: [clientScope, ...scopes.map(scope => this.scope(scope))] };
  }

  async ticket(tx: Tx, actor: Actor, id: string, permission: string = p.view, lock = false) {
    if (lock) await tx.$queryRaw`SELECT id FROM support_tickets WHERE id = ${id} FOR UPDATE`;
    const row = await tx.supportTicket.findFirst({ where: { id, ...await this.where(tx, actor, permission) } });
    if (!row) throw new NotFoundException('Ticket is unavailable.');
    return row;
  }

  async destination(tx: Tx, actor: Actor, departmentId: string | null, assigneeId: string | null) {
    const grant = await this.grant(tx, actor, p.assign);
    if (departmentId) {
      await this.clients.destination(tx, grant, departmentId);
      if (assigneeId && !await tx.user.count({
        where: { ...employeeFilter(departmentId), id: assigneeId, authenticationRetiredAt: null },
      })) throw new ConflictException('Choose an eligible employee in the destination department.');
    } else if (assigneeId) {
      throw new ConflictException('Select a department before selecting an employee.');
    }
  }
}
