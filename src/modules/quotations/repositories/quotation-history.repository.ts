import type { AuditAction, QuotationStatus } from '../../../generated/prisma/enums';
import type { Tx } from '../../settings/services/settings-store.service';
import type { Actor } from '../services/quotation-access.service';

export async function recordQuotation(tx: Tx, actor: Actor, input: {
  quoteId: string; revisionId: string; action: string; audit: AuditAction;
  previous?: QuotationStatus; next?: QuotationStatus; reason?: string; version?: number;
}) {
  await tx.quotationActivity.create({ data: {
    revisionId: input.revisionId, actorId: actor.sub, action: input.action,
    previousStatus: input.previous, nextStatus: input.next, reason: input.reason,
  } });
  await tx.auditLog.create({ data: {
    actorUserId: actor.sub, module: 'quotations', entityType: 'QUOTATION', entityId: input.quoteId,
    action: input.audit, newValues: { revisionId: input.revisionId, event: input.action,
      previous: input.previous ?? null, next: input.next ?? null, version: input.version ?? null },
  } });
}
