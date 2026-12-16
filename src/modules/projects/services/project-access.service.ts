import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, Project } from '../../../generated/prisma/client';
import { CatalogAccessService, type CatalogGrant } from '../../catalog/services/catalog-access.service';
import { active, employeeFilter, userLabel } from '../../clients/services/client-access.service';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { businessWorkDay } from '../repositories/work-intervals.repository';
import { executionPermissions as p } from '../constants/execution-permissions.constants';

export const terminalProjects: Project['status'][] = ['COMPLETED', 'CLOSED', 'CANCELLED'];
type Owner = Pick<Project, 'createdById' | 'managerId' | 'responsibleId' | 'departmentId'>;

@Injectable()
export class ProjectAccessService {
  constructor(private readonly access: CatalogAccessService) {}

  grant(tx: Tx, actor: Actor, permission: string) {
    return this.access.resolve(tx, actor, permission, 'execution');
  }

  where(grant: CatalogGrant): Prisma.ProjectWhereInput {
    if (grant.scopes.includes('ALL')) return {};
    const OR: Prisma.ProjectWhereInput[] = [];
    if (grant.scopes.includes('OWN')) OR.push({ createdById: grant.actorId });
    if (grant.scopes.includes('DEPARTMENT')) OR.push({ departmentId: { in: grant.departmentIds } });
    if (grant.scopes.includes('ASSIGNED')) {
      const today = businessWorkDay(new Date());
      OR.push({ managerId: grant.actorId }, { responsibleId: grant.actorId },
        { members: { some: { employeeId: grant.actorId, startOn: { lte: today },
          activeSlot: 1, OR: [{ endOn: null }, { endOn: { gte: today } }] } } });
    }
    return { OR };
  }

  async rows(tx: Tx, actor: Actor, ...permissions: string[]): Promise<Prisma.ProjectWhereInput> {
    const grants = await Promise.all([...new Set([p.view, ...permissions])].map(code => this.grant(tx, actor, code)));
    return { AND: grants.map(grant => this.where(grant)) };
  }

  async row(tx: Tx, actor: Actor, id: string, permission: string = p.view, lock = false) {
    const where = await this.rows(tx, actor, permission);
    if (lock) await tx.$queryRaw`SELECT id FROM projects WHERE id = ${id} FOR UPDATE`;
    const row = await tx.project.findFirst({ where: { id, ...where } });
    if (!row) throw new NotFoundException('Project not found.');
    return row;
  }

  async can(tx: Tx, actor: Actor, id: string, permission: string) {
    try {
      await this.row(tx, actor, id, permission);
      return true;
    } catch (error) {
      if (error instanceof ForbiddenException || error instanceof NotFoundException) return false;
      throw error;
    }
  }

  async destination(tx: Tx, actor: Actor, owner: Owner, permission: string = p.create) {
    const grant = await this.grant(tx, actor, permission);
    const assigned = owner.managerId === actor.sub || owner.responsibleId === actor.sub;
    if (!grant.scopes.includes('ALL') && (!grant.departmentIds.includes(owner.departmentId) ||
        !(grant.scopes.includes('DEPARTMENT') || (grant.scopes.includes('OWN') && owner.createdById === actor.sub) ||
          (grant.scopes.includes('ASSIGNED') && assigned)))) {
      throw new ForbiddenException('Project ownership is outside your authorized scope.');
    }
    if (!await tx.department.findFirst({ where: { id: owner.departmentId, ...active }, select: { id: true } }))
      throw new BadRequestException('Choose an active owning department.');
    await this.employee(tx, owner.departmentId, owner.managerId);
    if (owner.responsibleId) await this.employee(tx, owner.departmentId, owner.responsibleId);
  }

  async employee(tx: Tx, departmentId: string, id: string) {
    const employee = await tx.user.findFirst({
      where: { id, authenticationRetiredAt: null, ...employeeFilter(departmentId) }, select: userLabel,
    });
    if (!employee) throw new BadRequestException('Choose an active employee in the authorized department.');
    return employee;
  }

  async milestone(tx: Tx, projectId: string, id: string) {
    const milestone = await tx.projectMilestone.findUnique({ where: { id_projectId: { id, projectId } } });
    if (!milestone) throw new BadRequestException('The milestone does not belong to the selected project.');
    return milestone;
  }
}

export function ensureOpen(project: Pick<Project, 'status'>) {
  if (terminalProjects.includes(project.status)) throw new ConflictException('This project is closed to new execution activity.');
}
