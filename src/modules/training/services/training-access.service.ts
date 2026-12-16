import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, TrainingBatch } from '../../../generated/prisma/client';
import { CatalogAccessService, type CatalogGrant } from '../../catalog/services/catalog-access.service';
import { active, employeeFilter, userLabel } from '../../clients/services/client-access.service';
import { executionAudit } from '../../projects/repositories/execution-audit.repository';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { trainingPermissions as p } from '../constants/training-permissions.constants';

export const terminal = ['COMPLETED', 'CLOSED', 'CANCELLED'];
export const batchOpen = (batch: Pick<TrainingBatch, 'status'>) => {
  if (terminal.includes(batch.status)) throw new ConflictException('This batch is closed to new activity.');
};
export const trainingHistory = (tx: Tx, actor: Actor, batchId: string, action: string, details: Prisma.InputJsonObject) =>
  executionAudit(tx, actor, 'TrainingBatch', batchId, 'UPDATE', { action, ...details });

@Injectable()
export class TrainingAccessService {
  constructor(private readonly access: CatalogAccessService) {}

  grant(tx: Tx, actor: Actor, permission: string) {
    return this.access.resolve(tx, actor, permission, 'execution');
  }

  scoped(grant: CatalogGrant): Prisma.TrainingBatchWhereInput {
    if (grant.scopes.includes('ALL')) return {};
    const OR: Prisma.TrainingBatchWhereInput[] = [];
    if (grant.scopes.includes('OWN')) OR.push({ createdById: grant.actorId });
    if (grant.scopes.includes('DEPARTMENT')) OR.push({ departmentId: { in: grant.departmentIds } });
    if (grant.scopes.includes('ASSIGNED')) OR.push({ coordinatorId: grant.actorId },
      { trainers: { some: { employeeId: grant.actorId, activeSlot: 1 } } });
    return { OR };
  }

  async where(tx: Tx, actor: Actor, ...permissions: string[]): Promise<Prisma.TrainingBatchWhereInput> {
    const grants = await Promise.all([...new Set([p.view, ...permissions])].map(code => this.grant(tx, actor, code)));
    return { AND: grants.map(grant => this.scoped(grant)) };
  }

  async visible(tx: Tx, actor: Actor) {
    try {
      return await this.where(tx, actor);
    } catch (error) {
      if (!(error instanceof ForbiddenException)) throw error;
      return { OR: [] } satisfies Prisma.TrainingBatchWhereInput;
    }
  }

  async batch(tx: Tx, actor: Actor, id: string, permission: string = p.view, lock = false) {
    if (lock) await this.lockBatches(tx, [id]);
    const row = await tx.trainingBatch.findFirst({ where: { id, ...await this.where(tx, actor, permission) } });
    if (!row) throw new NotFoundException('Batch is unavailable.');
    return row;
  }

  async can(tx: Tx, actor: Actor, batchId: string, permission: string) {
    try {
      await this.batch(tx, actor, batchId, permission);
      return true;
    } catch (error) {
      if (error instanceof ForbiddenException || error instanceof NotFoundException) return false;
      throw error;
    }
  }

  async lockBatches(tx: Tx, ids: string[]) {
    for (const id of [...new Set(ids)].sort())
      await tx.$queryRaw`SELECT id FROM training_batches WHERE id = ${id} FOR UPDATE`;
  }

  async scheduleLock(tx: Tx) {
    const held = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM training_schedule_locks WHERE id = 1 FOR UPDATE`;
    if (held.length !== 1) throw new ConflictException('The scheduling coordinator is unavailable.');
  }

  async createAccess(tx: Tx, actor: Actor, departmentId: string, coordinatorId: string) {
    const grant = await this.grant(tx, actor, p.create);
    if (!grant.scopes.includes('ALL') && (!grant.departmentIds.includes(departmentId) ||
      !(grant.scopes.includes('OWN') || grant.scopes.includes('DEPARTMENT') ||
        (grant.scopes.includes('ASSIGNED') && coordinatorId === actor.sub))))
      throw new ForbiddenException('This training department is outside your scope.');
    if (!await tx.department.findFirst({ where: { id: departmentId, ...active } }))
      throw new BadRequestException('Choose an active department.');
    await this.employee(tx, departmentId, coordinatorId);
  }

  async employee(tx: Tx, departmentId: string, id: string) {
    const employee = await tx.user.findFirst({ where: { id, authenticationRetiredAt: null, ...employeeFilter(departmentId) },
      select: userLabel });
    if (!employee) throw new BadRequestException('Choose an active employee in this batch department.');
    return employee;
  }

  async placement(tx: Tx, batchId: string, id: string) {
    const row = await tx.trainingPlacement.findUnique({ where: { id_batchId: { id, batchId } } });
    if (!row) throw new NotFoundException('Enrollment placement is unavailable.');
    return row;
  }
}
