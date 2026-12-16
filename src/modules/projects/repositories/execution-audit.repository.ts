import type { AuditAction } from '../../../generated/prisma/enums';
import type { Prisma } from '../../../generated/prisma/client';
import type { Actor, Tx } from '../../settings/services/settings-store.service';

export function executionAudit(tx: Tx, actor: Actor | null, entityType: string, entityId: string,
  action: AuditAction, newValues: Prisma.InputJsonObject) {
  return tx.auditLog.create({ data: {
    module: 'execution', actorUserId: actor?.sub ?? null, entityType, entityId, action, newValues,
  } });
}
