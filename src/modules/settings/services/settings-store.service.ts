import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import type { AuditAction } from '../../../generated/prisma/enums';
import { PrismaService } from '../../../database/prisma.service';
import type { JwtPayload } from '../../auth/types/auth-session.types';

export type Actor = Pick<JwtPayload, 'sub' | 'userType'>;
export type Tx = Prisma.TransactionClient;
type SafeAuditValue = string | number | boolean | null | string[];

@Injectable()
export class SettingsStoreService {
  constructor(readonly db: PrismaService) {}

  internal(actor: Actor) {
    if (!actor?.sub || !['SUPER_ADMIN', 'EMPLOYEE'].includes(actor.userType))
      throw new ForbiddenException('Settings require an internal account.');
  }

  async allow(tx: Tx, actor: Actor, code: string) {
    this.internal(actor);
    if (actor.userType === 'SUPER_ADMIN') return;
    const permission = { code, status: 'ACTIVE' } as const;
    const direct = await tx.userPermission.findFirst({
      where: { userId: actor.sub, permission },
      select: { effect: true, dataScope: true },
    });
    if (direct?.effect === 'ALLOW' && direct.dataScope === 'ALL') return;
    if (!direct || (direct.effect === 'ALLOW' && direct.dataScope === null)) {
      const grant = await tx.rolePermission.findFirst({
        where: { permission, dataScope: 'ALL', role: { status: 'ACTIVE', deletedAt: null, users: { some: { userId: actor.sub } } } },
        select: { roleId: true },
      });
      if (grant) return;
    }
    throw new ForbiddenException('Settings require the relevant installation-wide permission.');
  }

  read<T>(actor: Actor, permission: string, query: (tx: Tx) => Promise<T>) {
    return this.db.$transaction(async tx => {
      await this.allow(tx, actor, permission);
      return query(tx);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }
  
  async lockInstallation(tx: Tx) {
    await tx.$executeRaw`INSERT INTO organization_profile (id, updated_at) VALUES (1, UTC_TIMESTAMP(3))
      ON DUPLICATE KEY UPDATE id = id`;
    await tx.$queryRaw`SELECT id FROM organization_profile WHERE id = 1 FOR UPDATE`;
  }

  async write<T>(actor: Actor, permission: string, change: (tx: Tx) => Promise<T>) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.db.$transaction(async tx => {
          await this.allow(tx, actor, permission);
          await this.lockInstallation(tx);
          if (actor.userType !== 'SUPER_ADMIN') await this.allow(tx, actor, permission);
          return change(tx);
        }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError)) throw error;
        if (error.code === 'P2002') throw new ConflictException('A Settings record already uses that value.');
        if (error.code !== 'P2034' && !(error.code === 'P2010' && ['1205', '1213'].includes(String(error.meta?.code))))
          throw error;
      }
    }
    throw new ConflictException('Settings changed concurrently. Retry the operation.');
  }

  audit(tx: Tx, actor: Actor, type: string, id: string, action: AuditAction, metadata: Record<string, SafeAuditValue>) {
    return tx.auditLog.create({
      data: { module: 'settings', actorUserId: actor.sub, entityType: type, entityId: id, action, newValues: metadata },
    });
  }
}
