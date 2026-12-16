import type { Prisma } from '../../../generated/prisma/client';
import type { SupportEventKind } from '../../../generated/prisma/enums';
import type { Actor, Tx } from '../../settings/services/settings-store.service';

export async function recordSupportEvent(tx: Tx, ticketId: string, kind: SupportEventKind,
  actor: Actor | null, data: Prisma.InputJsonObject, elapsedMs?: bigint) {
  const event = await tx.supportEvent.create({
    data: { ticketId, kind, actorId: actor?.sub, data, elapsedMs },
    select: { id: true },
  });
  await tx.auditLog.create({
    data: {
      module: 'support', actorUserId: actor?.sub, entityType: 'SUPPORT_TICKET', entityId: ticketId,
      action: kind === 'CREATED' ? 'CREATE' : 'UPDATE',
      newValues: { kind, eventId: event.id },
    },
  });
  return event;
}
