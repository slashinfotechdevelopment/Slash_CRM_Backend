import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, TrainingBatch } from '../../../generated/prisma/client';
import { ClientAccessService } from '../../clients/services/client-access.service';
import { list, record } from '../../commercial-documents/utils/document-projection.util';
import { hash } from '../../commercial-documents/services/issued-documents.service';
import { records } from '../../commercial-engagement/utils/acceptance-values.util';
import { DealAccessService } from '../../deals/services/deal-access.service';
import { QuotationAccessService } from '../../quotations/services/quotation-access.service';
import { amountLimit, D } from '../../quotations/utils/quotation-calculation.util';
import { commercialPermissions } from '../../commercial-documents/constants/document-permissions.constants';
import { bad, choice, dateOnly, decimal, idText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';

export const amount = (value: unknown) => decimal(value, 'commercial amount', 2, amountLimit);
const currencyCode = (value: unknown) => requiredText(value, 'currency', 3, /^[A-Z]{3}$/);
export const json = (value: unknown): Prisma.InputJsonObject => JSON.parse(JSON.stringify(value));
const frequencies = ['WEEKLY', 'MONTHLY', 'ONE_TIME'] as const;
const financialModels = ['FREE', 'FEE_BASED', 'STIPEND_BASED'] as const;
type Data = Omit<Prisma.TrainingEnrollmentUncheckedCreateInput,
  'participantId' | 'operationKey' | 'requestHash' | 'startsOn' | 'endsOn' | 'createdById'>;

@Injectable()
export class TrainingCommercialService {
  constructor(private readonly clients: ClientAccessService, private readonly deals: DealAccessService,
    private readonly quotations: QuotationAccessService) {}

  async resolve(tx: Tx, actor: Actor, batch: TrainingBatch, value: unknown): Promise<Data> {
    const body = object(value, ['type', 'clientId', 'dealId', 'acceptanceId', 'lineKey', 'terms']);
    const source = choice(body.type, ['DIRECT', 'DEAL', 'ACCEPTED_QUOTATION'], 'enrollment source');
    if (source === 'ACCEPTED_QUOTATION') return this.accepted(tx, actor, batch, idText(body.acceptanceId), body.lineKey);
    if (source === 'DEAL') return this.deal(tx, actor, batch, idText(body.dealId));
    const clientId = await this.client(tx, actor, idText(body.clientId));
    const terms = object(body.terms, ['currency', 'gross', 'discount', 'tax', 'gstDetails', 'advance', 'advanceDueOn',
      'finalDueOn', 'terms', 'stipendAmount', 'stipendFrequency', 'stipendConditions']);
    const currency = currencyCode(terms.currency), gross = amount(terms.gross), discount = amount(terms.discount);
    const net = gross.minus(discount), tax = amount(terms.tax), total = net.plus(tax), advance = amount(terms.advance);
    if (net.isNegative() || total.gt(amountLimit) || advance.gt(total)) bad('consistent direct fees, discounts and obligations');
    const advanceDueOn = terms.advanceDueOn ? dateOnly(terms.advanceDueOn, 'advance due date') : null;
    const finalDueOn = terms.finalDueOn ? dateOnly(terms.finalDueOn, 'final due date') : null;
    if (advanceDueOn && finalDueOn && advanceDueOn > finalDueOn) bad('payment due dates');
    const financialType = this.model(batch, record(batch.catalog).financialType);
    const stipend = this.stipend(financialType, terms.stipendAmount, terms.stipendFrequency, terms.stipendConditions);
    this.payable(financialType, total);
    const agreement = json({ provenance: 'DIRECT_TERMS', offeringId: batch.offeringId, planId: batch.planId,
      catalog: batch.catalog, terms: requiredText(terms.terms, 'direct enrollment terms', 12000),
      currency, gross, discount, net, tax, total, gstDetails: tax.gt(0) ? requiredText(terms.gstDetails, 'GST details', 4000) : null,
      payment: { advance: { amount: advance, dueOn: advanceDueOn },
        final: { amount: total.minus(advance), dueOn: finalDueOn } } });
    return { source, clientId, currency, net, tax, total, financialType, agreement, ...stipend };
  }

  private async accepted(tx: Tx, actor: Actor, batch: TrainingBatch, id: string, inputKey: unknown): Promise<Data> {
    const key = requiredText(inputKey, 'accepted line key', 40, /^[A-Za-z0-9_-]+$/);
    const accept = await tx.quotationAcceptance.findUnique({ where: { id }, include: {
      revision: { select: { issuedSnapshot: true, quotationId: true } },
      document: { select: { state: true, sha256: true, quotationRevisionId: true } },
    } });
    if (!accept) throw new NotFoundException('Accepted quotation is unavailable.');
    const quote = await this.quotations.row(tx, actor, accept.quotationId, commercialPermissions.acceptance, true);
    const deal = accept.dealId ? await this.deals.row(tx, actor, accept.dealId, undefined, false, true) : null;
    await tx.$queryRaw`SELECT id FROM quotation_acceptances WHERE id = ${id} FOR UPDATE`;
    const clientId = await this.client(tx, actor, quote.clientId);
    if (accept.acceptedHash !== hash(records(accept.acceptedSnapshot)) || accept.document.state !== 'READY' ||
        accept.document.sha256 !== accept.documentHash || accept.document.quotationRevisionId !== accept.revisionId ||
        accept.revision.quotationId !== quote.id || quote.dealId !== accept.dealId ||
        deal && (deal.clientId !== clientId || deal.status === 'CANCELLED'))
      throw new ConflictException('The accepted agreement requires reconciliation.');
    if (deal && (await tx.projectAllocation.findUnique({ where: { dealRevenueId: deal.id } }) ||
      await tx.trainingEnrollment.findUnique({ where: { dealRevenueId: deal.id } })))
      throw new ConflictException('The Deal revenue was already allocated.');
    if (await tx.projectAllocation.findFirst({ where: { acceptanceId: id, lineKey: key } }) ||
        await tx.trainingEnrollment.findUnique({ where: { acceptanceId_acceptanceLine: { acceptanceId: id, acceptanceLine: key } } }))
      throw new ConflictException('This accepted line was already allocated.');
    const config = record(record(accept.acceptedSnapshot).configuration);
    const selected = list(config.items).map(record).find(row => row.key === key && row.selected === true);
    const issued = list(record(accept.revision.issuedSnapshot).items).map(record)
      .find(row => record(row.item).key === key);
    if (!selected || !issued) return bad('selected issued line');
    const item = record(issued.item), commercial = record(issued.catalog);
    this.match(batch, item.offeringId, item.planId, commercial.businessType);
    const values = record(selected.amounts);
    const currency = currencyCode(config.currency), net = amount(values.net), tax = amount(values.tax), total = amount(values.grandTotal);
    if (!net.plus(tax).eq(total)) throw new ConflictException('The accepted allocation requires reconciliation.');
    const financialType = this.model(batch, record(commercial.catalog).pricingKind);
    this.payable(financialType, total);
    const stipend = this.stipend(financialType, commercial.stipendAmount, commercial.stipendFrequency,
      financialType === 'STIPEND_BASED' ? 'Eligibility follows the accepted internship agreement.' : undefined);
    const agreement = json({ provenance: 'ACCEPTED_QUOTATION', acceptanceId: id, quotationId: quote.id,
      revisionId: accept.revisionId, documentId: accept.documentId, acceptedHash: accept.acceptedHash,
      documentHash: accept.documentHash, termsHash: accept.termsHash,
      confirmedAt: accept.confirmedAt, configuration: config, issuedLine: issued, allocatedLine: selected });
    return { source: 'ACCEPTED_QUOTATION', clientId, dealId: deal?.id ?? null, acceptanceId: id,
      acceptanceLine: key, currency, net, tax, total, financialType, agreement, ...stipend };
  }

  private async deal(tx: Tx, actor: Actor, batch: TrainingBatch, id: string): Promise<Data> {
    const deal = await this.deals.row(tx, actor, id, undefined, false, true);
    if (deal.status !== 'CONFIRMED' || !deal.confirmationSnapshot) return bad('confirmed Deal');
    if (await tx.quotationAcceptance.findUnique({ where: { dealId: id } }))
      throw new ConflictException('Use the accepted primary quotation for this Deal.');
    if (await tx.projectAllocation.findUnique({ where: { dealRevenueId: id } }) ||
        await tx.trainingEnrollment.findUnique({ where: { dealRevenueId: id } }))
      throw new ConflictException('This Deal was already allocated.');
    const clientId = await this.client(tx, actor, deal.clientId);
    const snapshot = record(deal.confirmationSnapshot), catalog = record(snapshot.catalog);
    this.match(batch, deal.serviceOfferingId, deal.offeringPlanId, catalog.businessType);
    const currency = currencyCode(snapshot.currency), total = amount(snapshot.customerPayable), tax = amount(snapshot.taxAmount);
    const net = total.minus(tax), financialType = this.model(batch, catalog.pricingKind);
    if (net.isNegative()) throw new ConflictException('The confirmed Deal amounts require reconciliation.');
    this.payable(financialType, total);
    const stipend = this.stipend(financialType, snapshot.stipendAmount, snapshot.stipendFrequency,
      financialType === 'STIPEND_BASED' ? 'Eligibility follows the confirmed internship agreement.' : undefined);
    return { source: 'DEAL', clientId, currency, total, tax, net, financialType, dealId: id, dealRevenueId: id,
      agreement: json({ provenance: 'CONFIRMED_DEAL', dealId: id, offeringId: batch.offeringId, planId: batch.planId, snapshot }), ...stipend };
  }

  private async client(tx: Tx, actor: Actor, id: string) {
    const client = await this.clients.parent(tx, actor, id, undefined, 'current', true);
    if (client.status !== 'ACTIVE') return bad('active paying Client');
    return client.id;
  }

  private match(batch: TrainingBatch, offering: unknown, plan: unknown, kind: unknown) {
    if (batch.offeringId !== offering || batch.planId !== plan || batch.kind !== kind) bad('commercial offering and plan matching the batch');
  }

  private model(batch: TrainingBatch, input: unknown) {
    return batch.kind === 'INTERNSHIP' ? choice(input, financialModels, 'internship financial model') : null;
  }

  private payable(model: string | null, total: ReturnType<typeof D>) {
    if (model && model !== 'FEE_BASED' && !total.isZero()) bad('zero customer payable for this internship model');
  }

  private stipend(model: string | null, inputAmount: unknown, inputFrequency: unknown, inputConditions: unknown) {
    if (model !== 'STIPEND_BASED') {
      if (inputAmount != null || inputFrequency != null || inputConditions != null) bad('stipend terms for a stipend-based internship');
      return {};
    }
    const stipendAmount = amount(inputAmount);
    if (!stipendAmount.gt(0)) bad('positive stipend amount');
    return { stipendAmount, stipendFrequency: choice(inputFrequency, frequencies, 'stipend frequency'),
      stipendConditions: requiredText(inputConditions, 'stipend eligibility terms', 12000) };
  }
}

export function commercialPublic(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(commercialPublic);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !key.toLowerCase().includes('stipend'))
    .map(([key, field]) => [key, commercialPublic(field)]));
}
