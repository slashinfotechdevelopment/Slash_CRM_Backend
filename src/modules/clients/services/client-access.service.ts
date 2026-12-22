import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { DataScope } from '../../../generated/prisma/enums';
import { CatalogAccessService, type CatalogActor, type CatalogGrant } from '../../catalog/services/catalog-access.service';
import { clientPermissions as p } from '../constants/client-permissions.constants';

export const active = { status: 'ACTIVE', deletedAt: null } as const;
export const userLabel = { id: true, userCode: true, name: true } as const;
export const departmentLabel = { id: true, code: true, name: true } as const;
export type ClientActor = CatalogActor;
export type Tx = Prisma.TransactionClient;

export function employeeFilter(departmentId: string): Prisma.UserWhereInput {
  return {
    ...active, userType: { code: 'EMPLOYEE', status: 'ACTIVE' },
    employeeProfile: { isNot: null },
    departments: { some: { departmentId, department: active } },
  };
}

@Injectable()
export class ClientAccessService {
  constructor(private readonly access: CatalogAccessService) {}

  grant(tx: Tx, actor: ClientActor, permission: string) {
    return this.access.resolve(tx, actor, permission, 'clients');
  }

  where(grant: CatalogGrant): Prisma.ClientWhereInput {
    if (grant.scopes.includes(DataScope.ALL)) return {};
    const OR: Prisma.ClientWhereInput[] = [];
    if (grant.scopes.includes(DataScope.OWN)) OR.push({ createdById: grant.actorId });
    if (grant.scopes.includes(DataScope.ASSIGNED)) OR.push({
      assignments: { some: { employeeId: grant.actorId, ...active,
        employee: { ...active, userType: { code: 'EMPLOYEE', status: 'ACTIVE' },
          employeeProfile: { isNot: null } } } },
      departmentId: { in: grant.departmentIds },
    });
    if (grant.scopes.includes(DataScope.DEPARTMENT)) OR.push({ departmentId: { in: grant.departmentIds } });
    return { OR };
  }

  async parent(tx: Tx, actor: ClientActor, id: string, permission: string = p.view,
    mode: 'current' | 'archived' | 'any' = 'current', lock = false) {
    const codes = [...new Set([p.view, permission, ...(mode === 'current' ? [] : [p.archived])])];
    const grants = await Promise.all(codes.map((code) => this.grant(tx, actor, code)));
    if (lock) await tx.$queryRaw`SELECT id FROM clients WHERE id = ${id} FOR UPDATE`;
    const record = await tx.client.findFirst({
      where: { id, AND: grants.map((grant) => this.where(grant)),
        deletedAt: mode === 'any' ? undefined : mode === 'archived' ? { not: null } : null },
    });
    if (!record) throw new NotFoundException('Client not found.');
    return record;
  }

  async allowsParentAction(tx: Tx, actor: ClientActor, id: string, permission: string) {
    try {
      const grant = await this.grant(tx, actor, permission);
      return Boolean(await tx.client.findFirst({
        where: { id, deletedAt: null, AND: [this.where(grant)] }, select: { id: true },
      }));
    } catch (error) {
      if (error instanceof ForbiddenException) return false;
      throw error;
    }
  }

  departmentScope(grant: CatalogGrant, creating = false): Prisma.DepartmentWhereInput {
    if (grant.scopes.includes(DataScope.ALL)) return active;
    if (creating && !grant.scopes.some((scope) => scope === DataScope.OWN || scope === DataScope.DEPARTMENT))
      throw new ForbiddenException('This scope cannot create clients.');
    return { ...active, id: { in: grant.departmentIds } };
  }

  async destination(tx: Tx, grant: CatalogGrant, id: string, creating = false) {
    if (!await tx.department.findFirst({
      where: { AND: [{ id }, this.departmentScope(grant, creating)] }, select: { id: true },
    })) throw new ForbiddenException('Destination department is unavailable within your scope.');
  }

  async employee(tx: Tx, departmentId: string, id: string) {
    const employee = await tx.user.findFirst({
      where: { id, ...employeeFilter(departmentId) }, select: userLabel,
    });
    if (!employee) throw new BadRequestException('Employee is not eligible in the client department.');
    return employee;
  }

}
