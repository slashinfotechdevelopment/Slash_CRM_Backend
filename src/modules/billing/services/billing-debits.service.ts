import { ConflictException, Injectable } from '@nestjs/common';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { bad, idText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { BillingAccessService, billingAudit, billingLock, p } from './billing-access.service';
import { BillingDraftsService, readDraft } from './billing-drafts.service';
import { digest } from '../utils/billing-values.util';

@Injectable()
export class BillingDebitsService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: BillingAccessService, private readonly drafts: BillingDraftsService) {}

  create(actor: Actor, rawId: string, input: unknown) {
    const body = object(input, ['key', 'allocations', 'reason', 'termsEvidence']);
    const id = idText(rawId);
    const reason = requiredText(body.reason, 'Debit Note explanation', 500);
    const terms = requiredText(body.termsEvidence, 'authorized additional terms reference', 1000);
    const requestHash = digest({ id, body });
    return this.txs.write(async tx => {
      await billingLock(tx);
      const original = await this.access.invoice(tx, actor, id, p.adjust);
      if (original.kind !== 'INVOICE' || original.status !== 'ISSUED' || !original.number || !original.issuedAt)
        throw new ConflictException('Use an issued Tax Invoice as the original.');
      const snapshot = record(original.financial);
      const draft = readDraft({ key: body.key, clientId: original.clientId, currency: 'INR', kind: 'INVOICE', method: 'CHANGE_ORDER',
        place: snapshot.place, addressId: record(snapshot.address).id, allocations: body.allocations });
      const originalSources = await tx.billingAgreement.findMany({ where: { lines: { some: { claims: { some: { invoiceId: id } } } } },
        select: { acceptanceId: true, dealId: true, projectId: true } });
      for (const allocation of draft.allocations) {
        const line = await tx.billingAgreementLine.findUnique({ where: { id: allocation.lineId }, select: { agreementId: true } });
        if (!line) bad('accepted Change Order line');
        const agreement = await this.access.agreement(tx, actor, line.agreementId, p.adjust);
        if (!agreement.changeId) bad('Debit Note with an accepted Change Order');
        const change = await tx.changeOrderAcceptance.findUniqueOrThrow({ where: { id: agreement.changeId },
          select: { order: { select: { project: { select: { id: true, acceptanceId: true, dealId: true } } } } } });
        const project = change.order.project;
        if (!originalSources.some(source => source.projectId === project.id ||
          (source.acceptanceId && source.acceptanceId === project.acceptanceId) || (source.dealId && source.dealId === project.dealId)))
          throw new ConflictException('The accepted Change Order does not extend the original invoice agreement.');
      }
      const row = await this.drafts.save(tx, actor, { ...draft, kind: 'DEBIT_NOTE' }, { requestHash,
        original: { id, number: original.number, issuedAt: original.issuedAt, reason, terms } });
      await billingAudit(tx, actor, 'BillingInvoice', row.id, 'DEBIT_DRAFT', { originalId: id, originalNumber: string(original.number) });
      return row;
    });
  }
}
