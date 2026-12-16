import { ConflictException } from '@nestjs/common';
import type { Tx } from '../../settings/services/settings-store.service';
import { billingLock } from '../services/billing-access.service';

export async function permitWorkCorrection(tx: Tx, id: string) {
  await billingLock(tx);
  const blocked = await tx.$queryRaw<unknown[]>`
    SELECT u.invoice_id
    FROM billing_work_approvals a
    JOIN billing_work_uses u ON u.approval_id = a.id
    JOIN billing_invoices i ON i.id = u.invoice_id
    WHERE a.work_log_id = ${id} AND (
      i.status IN ('DRAFT','PENDING_APPROVAL','APPROVED','REJECTED')
      OR (i.status = 'ISSUED' AND EXISTS (
        SELECT 1 FROM billing_claims original
        WHERE original.invoice_id = i.id AND original.total > COALESCE((
          SELECT SUM(credit.total) FROM billing_claims credit
          JOIN billing_invoices note ON note.id = credit.invoice_id
          WHERE note.original_id = i.id AND note.kind = 'CREDIT_NOTE' AND note.status = 'ISSUED'
            AND JSON_UNQUOTE(JSON_EXTRACT(credit.snapshot, '$.mode')) = 'CORRECTION_REBILL'
            AND credit.line_id = original.line_id
        ), 0)
      ))
    )
    LIMIT 1`;
  if (blocked.length) throw new ConflictException('Withdraw reserved drafts and issue complete correction credits before correcting billed work.');
}
