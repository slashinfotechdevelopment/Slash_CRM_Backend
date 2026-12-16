import { ConflictException, Injectable } from '@nestjs/common';
import { BillingKind } from '../../../generated/prisma/enums';
import { D, amountLimit, fixed, quotationTotals, readDiscount, type CommercialLine } from '../../quotations/utils/quotation-calculation.util';
import { QuotationTaxService, taxModes } from '../../quotations/services/quotation-tax.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { previewDay } from '../../settings/documents/services/document-numbering.service';
import { bad, choice, dateOnly, decimal, idText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { BillingAccessService, billingLock, p } from './billing-access.service';
import { BillingPartiesService } from './billing-parties.service';
import { BillingSourcesService } from './billing-sources.service';
import { acceptedLine, billingKey, digest, inr } from '../utils/billing-values.util';

@Injectable()
export class BillingDirectService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: BillingAccessService,
    private readonly parties: BillingPartiesService, private readonly sources: BillingSourcesService) {}

  create(actor: Actor, input: unknown) {
    const body = object(input, ['key', 'clientId', 'currency', 'place', 'addressId', 'commercialReference',
      'terms', 'lines', 'overallDiscount', 'kind']);
    const clientId = idText(body.clientId), key = billingKey(body.key);
    const kind = choice(body.kind, [BillingKind.INVOICE, BillingKind.BILL_OF_SUPPLY, BillingKind.PROFORMA_INVOICE], 'document kind');
    inr(body.currency);
    const reference = requiredText(body.commercialReference, 'authorized commercial terms reference', 150);
    const terms = requiredText(body.terms, 'payment terms', 2000);
    const rows = body.lines;
    if (!Array.isArray(rows) || !rows.length || rows.length > 100) bad('direct agreement lines');
    const originKey = 'DIRECT:' + digest({ clientId, reference: reference.toLowerCase() });
    const requestHash = digest({ ...body, key });
    return this.txs.write(async tx => {
      await billingLock(tx);
      await this.access.destination(tx, actor, clientId, p.create);
      const prior = await tx.billingAgreement.findUnique({ where: { originKey } });
      if (prior) {
        const evidence = prior.snapshot as { evidence?: { requestHash?: string } };
        if (evidence.evidence?.requestHash !== requestHash) throw new ConflictException('The direct commercial reference already exists.');
        return this.access.agreement(tx, actor, prior.id);
      }
      const parties = await this.parties.resolve(tx, clientId, body.addressId, body.place, kind);
      const tax = new QuotationTaxService(tx, { date: dateOnly(previewDay(undefined), 'business date'), currency: 'INR',
        placeState: parties.place, supplyKind: 'DOMESTIC', eligibilityReference: null, organization: parties.organization });
      const lines = [];
      for (const [index, entry] of rows.entries()) {
        const row = object(entry, ['description', 'unit', 'quantity', 'rate', 'sacHsn', 'taxCodeId', 'taxMode', 'discount']);
        const quantity = decimal(row.quantity, 'quantity', 4, '9999999');
        if (quantity.lte(0)) bad('positive service quantity');
        const line: CommercialLine & { tax: Awaited<ReturnType<QuotationTaxService['resolve']>> } = {
          key: 'L' + String(index + 1), description: requiredText(row.description, 'service description', 1200),
          unit: requiredText(row.unit, 'service unit', 32), quantity: quantity.toString(),
          rate: decimal(row.rate, 'selling rate', 4, amountLimit).toString(),
          sacHsn: requiredText(row.sacHsn, 'SAC or HSN', 8, /^\d{4,8}$/),
          tax: await tax.resolve(row.taxCodeId ? idText(row.taxCodeId) : null, choice(row.taxMode, taxModes, 'tax mode')),
          discount: readDiscount(row.discount), optional: false, selected: true, duration: null, source: 'CUSTOM', pricing: 'QUANTITY',
        };
        lines.push(line);
      }
      const calculated = quotationTotals(lines, readDiscount(body.overallDiscount)).selected;
      const accepted = lines.map((line, index) => {
        const result = calculated.items[index];
        return { key: line.key, ...acceptedLine(line, result, result.components, line.tax) };
      });
      return this.sources.persist(tx, actor, { source: 'DIRECT', clientId, originKey,
        evidence: { reference, terms, requestHash, totals: calculated, supply: parties }, lines: accepted, payment: { final: fixed(D(calculated.grandTotal)) } });
    });
  }
}
