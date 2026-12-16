import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { ChangeOrderRevision } from '../../../generated/prisma/client';
import { record } from '../../commercial-documents/utils/document-projection.util';
import { day } from '../../quotations/utils/quotation-input.util';
import { previewDay } from '../../settings/documents/services/document-numbering.service';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { executionPermissions as p } from '../../projects/constants/execution-permissions.constants';
import { ProjectAccessService } from '../../projects/services/project-access.service';

export const issuedChangeStatuses = ['ISSUED', 'SENT'] as const;
export const issuedChange = (row: Pick<ChangeOrderRevision, 'status'>) => (issuedChangeStatuses as readonly string[]).includes(row.status);
export const activeChange = (row: ChangeOrderRevision) => row.current && issuedChange(row) && day(row.validUntil) >= previewDay(undefined);

@Injectable()
export class ChangeOrderAccessService {
  constructor(private readonly projects: ProjectAccessService) {}

  async lock(tx: Tx, projectId: string, orderId: string) {
    await tx.$queryRaw`SELECT id FROM projects WHERE id = ${projectId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM change_orders WHERE id = ${orderId} FOR UPDATE`;
  }

  async row(tx: Tx, actor: Actor, id: string, permission: string = p.changeView, lock = false) {
    const order = await tx.changeOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('Change Order not found.');
    if (lock) await this.lock(tx, order.projectId, order.id);
    const project = await this.projects.row(tx, actor, order.projectId, p.changeView);
    if (permission !== p.changeView) await this.projects.row(tx, actor, order.projectId, permission);
    const current = await tx.changeOrder.findUniqueOrThrow({ where: { id } });
    const revision = await tx.changeOrderRevision.findFirst({ where: { orderId: id, current: true } });
    if (!revision) throw new ConflictException('The current Change Order revision is unavailable.');
    return { order: current, project, revision };
  }

  async assertReviewer(tx: Tx, actor: Actor, projectId: string, ruleRoles: string[], excluded: string[]) {
    if (actor.userType !== 'EMPLOYEE' || excluded.includes(actor.sub) || !ruleRoles.length ||
        !await tx.user.findFirst({ where: { id: actor.sub, status: 'ACTIVE', deletedAt: null, authenticationRetiredAt: null,
          emailVerifiedAt: { not: null }, userType: { code: 'EMPLOYEE', status: 'ACTIVE' }, employeeProfile: { isNot: null },
          userRoles: { some: { roleId: { in: ruleRoles }, role: { status: 'ACTIVE', deletedAt: null } } } }, select: { id: true } }) ||
        !await this.projects.can(tx, actor, projectId, p.changeDecide) || !await this.projects.can(tx, actor, projectId, p.changeView))
      throw new ConflictException('An eligible independent employee with the required role must approve this Change Order.');
  }
}

export function changeEditors(row: ChangeOrderRevision, creator: string) {
  return [...new Set([creator, ...((record(row.draft).editors as string[] | undefined) ?? [])])];
}
