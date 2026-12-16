import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { activeLoginIdentity } from '../../auth/utils/auth-eligibility.util';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import type { Layout, TargetType } from '../utils/insight-layout-resolution.util';

@Injectable()
export class InsightLayoutRepository {
  async applicable(tx: Tx, userId: string) {
    const role = await tx.userRole.findMany({ where: { userId, role: { status: 'ACTIVE', deletedAt: null } },
      select: { roleId: true } });
    const department = await tx.userDepartment.findMany({ where: { userId, department: { status: 'ACTIVE', deletedAt: null } },
      select: { departmentId: true } });
    return tx.dashboardLayout.findMany({ where: { active: true, OR: [
      { targetType: 'SYSTEM', targetId: '' }, { targetType: 'EMPLOYEE', targetId: userId },
      { targetType: 'ROLE', targetId: { in: role.map(item => item.roleId) } },
      { targetType: 'DEPARTMENT', targetId: { in: department.map(item => item.departmentId) } },
    ] } });
  }

  async employee(tx: Tx, userId: string) {
    const user = await tx.user.findFirst({ where: { id: userId, ...activeLoginIdentity, userType: { code: 'EMPLOYEE', status: 'ACTIVE' } },
      select: { id: true } });
    if (!user) throw new NotFoundException('Active employee is unavailable.');
    return { sub: user.id, userType: 'EMPLOYEE' } satisfies Actor;
  }

  async target(tx: Tx, type: TargetType, input: unknown) {
    if (type === 'SYSTEM') return '';
    const id = idText(input);
    const where = { id, status: 'ACTIVE', deletedAt: null } as const;
    if (type === 'EMPLOYEE') return (await this.employee(tx, id)).sub;
    const result = type === 'ROLE' ? await tx.role.findFirst({ where, select: { id: true } }) :
      await tx.department.findFirst({ where, select: { id: true } });
    if (!result) throw new NotFoundException('Layout target is unavailable.');
    return id;
  }

  async saveLayout(tx: Tx, actor: Actor, data: Layout) {
    const { targetType, targetId, revision, ...values } = data;
    const key = { targetType, targetId };
    const previous = await tx.dashboardLayout.findUnique({ where: { targetType_targetId: key } });
    const update = { ...values, widgets: values.widgets as Prisma.InputJsonValue };
    await this.revision(revision, previous, async () => {
      await tx.dashboardLayout.create({ data: { ...key, ...update } });
    }, async () => (await tx.dashboardLayout.updateMany({ where: { ...key, revision },
      data: { ...update, revision: { increment: 1 } } })).count);
    await tx.auditLog.create({ data: { module: 'insights', actorUserId: actor.sub, entityType: 'DashboardLayout',
      entityId: targetId || 'SYSTEM', action: previous ? 'UPDATE' : 'CREATE',
      oldValues: previous ? { priority: previous.priority, active: previous.active, section: previous.section,
        widgets: previous.widgets, revision: previous.revision } : undefined,
      newValues: { ...values, targetType, revision: revision + 1 } } });
    return { revision: revision + 1 };
  }

  async savePreference(tx: Tx, actor: Actor, next: { section: string | null; widgets: Prisma.InputJsonValue; revision: number }) {
    const { revision, ...values } = next;
    const userId = actor.sub;
    const previous = await tx.dashboardPreference.findUnique({ where: { userId } });
    await this.revision(revision, previous, async () => {
      await tx.dashboardPreference.create({ data: { userId, ...values } });
    }, async () => (await tx.dashboardPreference.updateMany({ where: { userId, revision },
      data: { ...values, revision: { increment: 1 } } })).count);
    await tx.auditLog.create({ data: { module: 'insights', actorUserId: userId, entityType: 'DashboardPreference',
      entityId: userId, action: previous ? 'UPDATE' : 'CREATE', newValues: { ...values, revision: revision + 1 } } });
    return { revision: revision + 1 };
  }

  private async revision(expected: number, current: { revision: number } | null,
    create: () => Promise<void>, update: () => Promise<number>) {
    if (expected !== (current?.revision ?? 0)) throw new ConflictException('The dashboard changed. Reload and try again.');
    try {
      if (!current) await create();
      else if (!await update()) throw new ConflictException('The dashboard changed. Reload and try again.');
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2034'].includes(error.code))
        throw new ConflictException('The dashboard changed. Reload and try again.');
      throw error;
    }
  }
}
