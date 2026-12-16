import { Injectable } from '@nestjs/common';
import type { Deal, Prisma, QuotationItem, QuotationRevision } from '../../../generated/prisma/client';
import type { Tx } from '../../settings/services/settings-store.service';
import { bad, requiredText } from '../../settings/utils/settings-input.util';
import { type Actor, QuotationAccessService } from './quotation-access.service';
import { type Advance, type Discount, paymentAmounts, quotationTotals, readDiscount } from '../utils/quotation-calculation.util';
import { currencyCode, optionalId, quoteDate, readAdvance, readFinal, textTerms, type FinalPayment } from '../utils/quotation-input.util';
import { QuotationItemsService } from './quotation-items.service';
import { quotationPermissions as p } from '../constants/quotation-permissions.constants';
import { QuotationSourcesService, type SourceRefs } from './quotation-sources.service';
import { QuotationTaxService, readSupply } from './quotation-tax.service';

const rounding = { scale: 2, rateScale: 4, mode: 'HALF_UP', allocation: 'LARGEST_REMAINDER' } as const;

interface Terms {
  validityDays: number;
  customerReference: string | null;
  notes: string | null;
  terms: string | null;
  exclusions: string | null;
  advance: Advance;
  finalPayment: FinalPayment;
  supplyKind: 'DOMESTIC' | 'EXPORT' | 'SEZ';
  placeState: string | null;
  eligibilityReference: string | null;
  overallDiscount: Discount | null;
}
export const termsOf = (revision: QuotationRevision) => revision.terms as unknown as Terms;
const comparable = (value: unknown) => JSON.stringify(value);

@Injectable()
export class QuotationDraftService {
  constructor(private readonly items: QuotationItemsService, private readonly access: QuotationAccessService, private readonly refs: QuotationSourcesService) {}

  async prepare(tx: Tx, actor: Actor, owner: SourceRefs, body: Record<string, unknown>,
    deal: Deal | null, prior?: { revision: QuotationRevision; items: QuotationItem[] }) {
    const [finance, org, document] = await Promise.all([
      tx.organizationFinanceSettings.findUnique({ where: { profileId: 1 } }),
      tx.organizationProfile.findUnique({ where: { id: 1 }, select: { supplierState: true, gstin: true } }),
      tx.organizationDocumentPreference.findUnique({ where: { kind: 'QUOTATION' } }),
    ]);
    const date = quoteDate({ ...body, validityDays: body.validityDays ?? document?.validityDays });
    const currency = currencyCode(body.currency ?? deal?.currency ?? finance?.currency ?? 'INR');
    const contactId = optionalId(body.contactId), addressId = optionalId(body.addressId);
    const preparedById = optionalId(body.preparedById) ??
      (actor.userType === 'EMPLOYEE' ? actor.sub : owner.assignedToId) ?? bad('prepared-by employee');
    await this.access.employee(tx, owner.departmentId, preparedById);
    const clientRecipients = await this.refs.contacts(tx, owner.clientId, contactId, addressId);
    const subject = requiredText(body.subject ?? deal?.title, 'quotation subject', 180);
    const { internalNotes, ...text } = textTerms({ ...body, terms: body.terms === undefined ? document?.terms ?? null : body.terms });
    const documentAdvance = document?.advanceMode === 'INHERIT' ? null : document?.advanceMode;
    const defaultAdvance: Advance = currency === (finance?.currency ?? 'INR') ?
      readAdvance({ mode: documentAdvance ?? finance?.advanceMode ?? 'NONE',
        value: (documentAdvance == null ? finance?.advanceValue : document?.advanceValue)?.toFixed(2) ?? null }) :
      { mode: 'NONE', value: null };
    const defaultTermsId = document?.paymentTermsId ?? finance?.defaultTermsId ?? null;
    const defaultFinal: FinalPayment = { kind: defaultTermsId ? 'CONFIGURED' : 'COMPLETION', date: null, termsId: defaultTermsId };
    const previous = prior && termsOf(prior.revision);
    const advance = body.advance === undefined ? previous?.advance ?? defaultAdvance : readAdvance(body.advance);
    const finalPayment = body.finalPayment === undefined ? previous?.finalPayment ?? defaultFinal : readFinal(body.finalPayment, date.quotationDate);
    if (finalPayment.date && finalPayment.date < date.quotationDate.toISOString().slice(0, 10)) bad('final payment date');
    if (comparable(advance) !== comparable(previous?.advance ?? defaultAdvance) ||
        comparable(finalPayment) !== comparable(previous?.finalPayment ?? defaultFinal))
      await this.access.require(tx, actor, p.terms, owner);
    if (finalPayment.termsId && !await tx.paymentTerms.findFirst({ where: { id: finalPayment.termsId, status: 'ACTIVE' }, select: { id: true } }))
      bad('active payment term');
    const imported = body.items === undefined && Boolean(deal);
    const overallDiscount = imported && deal?.discountType && deal.discountValue ?
      { type: deal.discountType, value: deal.discountValue.toString() } : readDiscount(body.overallDiscount);
    if (!imported && comparable(overallDiscount) !== comparable(previous?.overallDiscount ?? null))
      await this.access.require(tx, actor, p.discount, owner);
    const supply = readSupply(body);
    const tax = new QuotationTaxService(tx, { ...supply, currency, date: date.quotationDate, organization: org });
    const lines = await this.items.normalize(tx, actor, owner, body.items ?? (!deal ? [] : undefined),
      currency, tax, prior?.items ?? [], deal);
    const totals = quotationTotals(lines.map(line => line.line), overallDiscount);
    const payment = paymentAmounts(totals.selected.grandTotal, advance);
    const terms = { ...text, ...supply, validityDays: date.validityDays, advance, finalPayment, overallDiscount } satisfies Terms;
    const result = { ...totals, rounding, payment };
    const data = { subject, quotationDate: date.quotationDate, validUntil: date.validUntil, currency,
      contactId, addressId, preparedById, internalNotes, terms, totals: result, grandTotal: totals.selected.grandTotal,
    } satisfies Omit<Prisma.QuotationRevisionUncheckedCreateInput, 'quotationId' | 'revision' | 'updatedById'>;
    return { data, lines, recipients: clientRecipients };
  }
}
