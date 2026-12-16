import { ConflictException, Injectable } from '@nestjs/common';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { checkVersion, idText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { BillingAccessService, billingAudit, billingLock, p } from './billing-access.service';
import { BillingDraftsService, readDraft } from './billing-drafts.service';
import { adjustment, digest, statutory } from '../utils/billing-values.util';

@Injectable()
export class BillingRevisionService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: BillingAccessService, private readonly drafts: BillingDraftsService) {}

  revise(actor: Actor, rawId: string, input: unknown) {
    const id = idText(rawId);
    const body = object(input, ['version', 'reason', 'draft']);
    const reason = requiredText(body.reason, 'revision reason', 500);
    const replacement = readDraft(body.draft);
    return this.txs.write(async tx => {
      await billingLock(tx);
      const prior = await this.access.invoice(tx, actor, id, p.edit);
      checkVersion(body.version, prior.version);
      if (prior.clientId !== replacement.clientId || prior.kind !== replacement.kind ||
        adjustment(prior.kind) || prior.method === 'HOURLY' ||
        !['DRAFT', 'PENDING_APPROVAL', 'REJECTED', 'APPROVED'].includes(prior.status))
        throw new ConflictException('This billing draft requires withdrawal and re-entry through its originating workflow.');
      if (statutory(prior.kind)) for (const claim of prior.claims) {
        await tx.billingAgreementLine.update({ where: { id: claim.lineId }, data: { reserved: { decrement: claim.total } } });
      }
      await tx.billingInvoice.update({ where: { id }, data: {
        status: 'WITHDRAWN', approvedHash: null, version: { increment: 1 },
      } });
      const key = digest({ actor: actor.sub, clientId: replacement.clientId, key: replacement.key });
      if (await tx.billingInvoice.count({ where: { operationKey: key } }))
        throw new ConflictException('Use a fresh idempotency key for the replacement draft.');
      const fresh = await this.drafts.save(tx, actor, replacement);
      if (fresh.id === id || fresh.status !== 'DRAFT') throw new ConflictException('Use a new key for the revised draft.');
      await billingAudit(tx, actor, 'BillingInvoice', id, 'REVISED', { reason, replacementId: fresh.id });
      await billingAudit(tx, actor, 'BillingInvoice', fresh.id, 'SUPERSEDES', { previousId: id, reason });
      return fresh;
    });
  }
}
