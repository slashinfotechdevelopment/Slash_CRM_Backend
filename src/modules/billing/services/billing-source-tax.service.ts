import { ConflictException, Injectable } from '@nestjs/common';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { D, fixed, rounded } from '../../quotations/utils/quotation-calculation.util';
import { QuotationTaxService, taxModes } from '../../quotations/services/quotation-tax.service';
import { gstState } from '../../settings/services/organization-settings.service';
import { choice, dateOnly, idText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Tx } from '../../settings/services/settings-store.service';
import { apportion, json, money } from '../utils/billing-values.util';

@Injectable()
export class BillingSourceTaxService {
  async confirm(tx: Tx, input: unknown, acceptedOn: Date, line: {
    net: string; tax: string; total: string; sacHsn: string; gst: { kind: string; rate: string; amount: string }[];
    taxTreatment: ReturnType<typeof json>;
  }, frozenRate?: unknown) {
    const body = object(input, ['place', 'sacHsn', 'code', 'mode', 'reference']);
    const place = gstState(body.place), mode = choice(body.mode, taxModes, 'agreed price tax mode');
    const sacHsn = requiredText(body.sacHsn, 'approved SAC or HSN', 8, /^\d{4,8}$/);
    const reference = requiredText(body.reference, 'approved commercial GST evidence reference', 1000);
    const organization = await tx.organizationProfile.findUnique({ where: { id: 1 },
      select: { supplierState: true, gstin: true } });
    const businessDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric',
      month: '2-digit', day: '2-digit' }).format(acceptedOn);
    const context = new QuotationTaxService(tx, { date: dateOnly(businessDate, 'commercial agreement date'), currency: 'INR',
      organization, placeState: place, supplyKind: 'DOMESTIC', eligibilityReference: null });
    const tax = await context.resolve(idText(body.code), mode);
    const weights = tax.components.map(component => D(component.rate));
    const sum = weights.reduce((amount, rate) => amount.plus(rate), D());
        const expected = rounded(mode === 'INCLUSIVE' ? money(line.total).mul(sum).div(D(100).plus(sum)) :
      money(line.net).mul(sum).div(100));
    if (!expected.eq(money(line.tax)) || (frozenRate !== null && frozenRate !== undefined && string(frozenRate) && !sum.eq(string(frozenRate))))
      throw new ConflictException('Tax evidence must reconcile exactly to the original agreed net, rate and tax.');
    const pieces = apportion(expected, weights);
    return { ...line, sacHsn, taxTreatment: json({ ...tax, reference, effectiveOn: businessDate }),
      gst: tax.components.map((component, index) => ({ ...component, amount: fixed(pieces[index]) })) };
  }
}

export function commercialTerms(source: unknown) {
  const evidence = record(record(source).evidence);
  const configuration = record(evidence.configuration);
  const terms = record(configuration.terms);
  const documentTerms = record(record(evidence.document).terms);
  return [string(evidence.terms), string(terms.termsAndConditions), string(terms.commercialTerms),
    string(record(terms.configured).description), string(record(terms.final).description), string(documentTerms.terms)]
    .filter(Boolean).join('\n');
}
