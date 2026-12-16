import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, Quotation } from '../../../generated/prisma/client';
import { CatalogAccessService, type CatalogActor, type CatalogGrant } from '../../catalog/services/catalog-access.service';
import { active, employeeFilter, type Tx } from '../../clients/services/client-access.service';
import { quotationPermissions as p } from '../constants/quotation-permissions.constants';

export type Actor = CatalogActor;
export type Ownership = Pick<Quotation, 'departmentId' | 'createdById' | 'assignedToId'>;

@Injectable()
export class QuotationAccessService {
  constructor(private readonly scopes: CatalogAccessService) { }

  grant(tx: Tx, actor: Actor, code: string) {
    return this.scopes.resolve(tx, actor, code, 'deals');
  }

  where(grant: CatalogGrant): Prisma.QuotationWhereInput {
    if (grant.scopes.includes('ALL')) return {};
    const OR: Prisma.QuotationWhereInput[] = [];
    if (grant.scopes.includes('OWN')) OR.push({ createdById: grant.actorId });
    if (grant.scopes.includes('ASSIGNED')) OR.push({ assignedToId: grant.actorId });
    if (grant.scopes.includes('DEPARTMENT')) OR.push({ departmentId: { in: grant.departmentIds } });
    return { OR };
  }

  matches(grant: CatalogGrant, owner: Ownership) {
    return grant.scopes.includes('ALL') ||
      (grant.scopes.includes('OWN') && owner.createdById === grant.actorId) ||
      (grant.scopes.includes('ASSIGNED') && owner.assignedToId === grant.actorId) ||
      (grant.scopes.includes('DEPARTMENT') && grant.departmentIds.includes(owner.departmentId));
  }

  async allowed(tx: Tx, actor: Actor, permission: string, owner: Ownership) {
    try {
      return this.matches(await this.grant(tx, actor, permission), owner);
    } catch (error) {
      if (error instanceof ForbiddenException) return false;
      throw error;
    }
  }

  async require(tx: Tx, actor: Actor, permission: string, owner: Ownership) {
    if (!await this.allowed(tx, actor, permission, owner))
      throw new ForbiddenException('The quotation operation is outside your authorized scope.');
  }

  async destination(tx: Tx, actor: Actor, owner: Ownership) {
    const grant = await this.grant(tx, actor, p.create);
    if (!this.matches(grant, owner) || (!grant.scopes.includes('ALL') && !grant.departmentIds.includes(owner.departmentId)))
      throw new ForbiddenException('The destination department is outside your scope.');
    if (!await tx.department.findFirst({ where: { id: owner.departmentId, ...active }, select: { id: true } }))
      throw new NotFoundException('Active owning department not found.');
  }

  async employee(tx: Tx, departmentId: string, id: string) {
    if (!await tx.user.findFirst({ where: { id, ...employeeFilter(departmentId) }, select: { id: true } }))
      throw new NotFoundException('Employee is unavailable in the owning department.');
  }

  async row(tx: Tx, actor: Actor, id: string, permission: string = p.view, lock = false) {
    const grants = await Promise.all([...new Set([p.view, permission])].map(code => this.grant(tx, actor, code)));
    if (lock) await tx.$queryRaw`SELECT id FROM quotations WHERE id = ${id} FOR UPDATE`;
    const row = await tx.quotation.findFirst({ where: { id, AND: grants.map(grant => this.where(grant)) } });
    if (!row) throw new NotFoundException('Quotation not found.');
    return row;
  }
}
