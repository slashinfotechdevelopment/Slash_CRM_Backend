import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { CatalogAccessService, type CatalogActor, type CatalogGrant } from '../../catalog/services/catalog-access.service';
import { active, employeeFilter, type Tx } from '../../clients/services/client-access.service';
import { dealPermissions as p } from '../constants/deal-permissions.constants';

interface Ownership { departmentId: string; assignedToId?: string | null }

@Injectable()
export class DealAccessService {
  constructor(private readonly grants: CatalogAccessService) {}

  async grant(tx: Tx, actor: CatalogActor, code: string) {
    const grant = await this.grants.resolve(tx, actor, code, 'deals');
    if (!grant.scopes.some(scope => ['OWN', 'ASSIGNED', 'DEPARTMENT', 'ALL'].includes(scope)))
      throw new ForbiddenException('Deal data scope is unavailable.');
    return grant;
  }

  where(grant: CatalogGrant): Prisma.DealWhereInput {
    if (grant.scopes.includes('ALL')) return {};
    const OR: Prisma.DealWhereInput[] = [];
    if (grant.scopes.includes('OWN')) OR.push({ createdById: grant.actorId });
    if (grant.scopes.includes('ASSIGNED')) OR.push({ assignedToId: grant.actorId });
    if (grant.scopes.includes('DEPARTMENT')) OR.push({ departmentId: { in: grant.departmentIds } });
    return { OR };
  }

  async row(tx: Tx, actor: CatalogActor, id: string, code: string = p.view, archived = false, lock = false) {
    const codes = [...new Set([p.view, code, ...(archived ? [p.archived] : [])])];
    const grants = await Promise.all(codes.map(permission => this.grant(tx, actor, permission)));
    if (lock) await tx.$queryRaw`SELECT id FROM deals WHERE id = ${id} FOR UPDATE`;
    const row = await tx.deal.findFirst({
      where: { id, deletedAt: archived ? { not: null } : null, AND: grants.map(grant => this.where(grant)) },
    });
    if (!row) throw new NotFoundException('Deal not found.');
    return row;
  }

  destinationWhere(grant: CatalogGrant): Prisma.DealWhereInput {
    if (grant.scopes.includes('ALL')) return {};
    const OR: Prisma.DealWhereInput[] = [];
    if (grant.scopes.includes('OWN')) OR.push({ createdById: grant.actorId });
    if (grant.scopes.includes('ASSIGNED')) OR.push({ assignedToId: grant.actorId });
    return { departmentId: { in: grant.departmentIds }, ...(grant.scopes.includes('DEPARTMENT') ? {} : { OR }) };
  }

  destination(grant: CatalogGrant, owner: Ownership, creator: string) {
    const scopes = grant.scopes;
    const member = grant.departmentIds.includes(owner.departmentId);
    if (scopes.includes('ALL') || (member && (
      scopes.includes('DEPARTMENT') || (scopes.includes('OWN') && creator === grant.actorId) ||
      (scopes.includes('ASSIGNED') && owner.assignedToId === grant.actorId)
    ))) return;
    throw new ForbiddenException('Destination ownership is outside your Deal scope.');
  }

  departments(grant: CatalogGrant): Prisma.DepartmentWhereInput {
    return grant.scopes.includes('ALL') ? active : { ...active, id: { in: grant.departmentIds } };
  }

  async eligibleOwner(tx: Tx, owner: Ownership) {
    if (!await tx.department.findFirst({ where: { id: owner.departmentId, ...active }, select: { id: true } }))
      throw new BadRequestException('Choose an active owning department.');
    if (owner.assignedToId && !await tx.user.findFirst({
      where: { id: owner.assignedToId, ...employeeFilter(owner.departmentId) }, select: { id: true },
    })) throw new BadRequestException('Choose an eligible employee in the owning department.');
  }
}
