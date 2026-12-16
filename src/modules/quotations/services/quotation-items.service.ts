import { Injectable } from '@nestjs/common';
import type { Deal, Prisma, QuotationItem } from '../../../generated/prisma/client';
import type { Tx } from '../../settings/services/settings-store.service';
import { DealCommercialService } from '../../deals/services/deal-commercial.service';
import { bad, choice, decimal, integer, nullableText, object, optionalBool, requiredText } from '../../settings/utils/settings-input.util';
import { amountLimit, D, itemSources, pricingMethods, readDiscount, type CommercialLine, type Discount, type PricingMethod } from '../utils/quotation-calculation.util';
import { type Actor, type Ownership, QuotationAccessService } from './quotation-access.service';
import { optionalId, type BusinessType } from '../utils/quotation-input.util';
import { quotationPermissions as p } from '../constants/quotation-permissions.constants';
import { QuotationTaxService, taxModes } from './quotation-tax.service';

interface PriceSource {
  businessType: BusinessType;
  currency: string;
  title: string;
  pricing: PricingMethod;
  rate: string;
  discount: Discount | null;
  noPayable: boolean;
  taxMode: typeof taxModes[number];
  taxRate: string | null;
  catalog?: Prisma.InputJsonValue;
  stipendAmount?: string | null;
  stipendFrequency?: string | null;
}
type CalculationTax = Awaited<ReturnType<QuotationTaxService['resolve']>>;
type ItemInput = Omit<CommercialLine, 'tax'> & { offeringId: string | null; planId: string | null;
  taxCodeId: string | null; taxMode: typeof taxModes[number]; sortOrder: number };
export type NormalizedLine = {
  line: CommercialLine; input: ItemInput; sourceSnapshot: PriceSource | null; tax: CalculationTax;
};
const itemFields = ['key', 'source', 'pricing', 'description', 'unit', 'quantity', 'rate', 'duration', 'sacHsn',
  'discount', 'optional', 'selected', 'taxCodeId', 'taxMode', 'offeringId', 'planId', 'sortOrder'];

export function storedInput(row: QuotationItem) { return row.input as unknown as ItemInput; }
export function storedLine(row: QuotationItem): CommercialLine { return { ...storedInput(row), tax: row.taxSnapshot as unknown as CalculationTax }; }
export function sourceType(row: QuotationItem): BusinessType {
  return (row.sourceSnapshot as unknown as PriceSource | null)?.businessType ?? 'CUSTOM';
}

@Injectable()
export class QuotationItemsService {
  constructor(private readonly catalog: DealCommercialService, private readonly access: QuotationAccessService) {}

  async normalize(tx: Tx, actor: Actor, owner: Ownership, input: unknown, currency: string, tax: QuotationTaxService,
    existing: QuotationItem[], deal: Deal | null = null,
    authorize = (permission: string) => this.access.require(tx, actor, permission, owner)): Promise<NormalizedLine[]> {
    if (input === undefined && deal) return this.fromDeal(deal, currency, tax);
    if (!Array.isArray(input) || input.length > 60) bad('up to 60 quotation items');
    const old = new Map(existing.map(row => [row.key, row])), keys = new Set<string>();
    const rows: NormalizedLine[] = [];
    for (const [index, value] of input.entries()) {
      const fields = object(value, itemFields);
      const key = requiredText(fields.key, 'item key', 36, /^[A-Za-z0-9_-]+$/);
      if (keys.has(key)) bad('duplicate item key');
      keys.add(key);
      rows.push(await this.line(tx, actor, fields, key, index, currency, tax, authorize, old.get(key)));
    }
    return rows.sort((a, b) => a.input.sortOrder - b.input.sortOrder || a.input.key.localeCompare(b.input.key));
  }

  private async catalogSource(tx: Tx, actor: Actor, offeringId: string, planId: string | null): Promise<PriceSource> {
    const { offering, plan } = await this.catalog.selection(tx, actor, { serviceOfferingId: offeringId, offeringPlanId: planId });
    const terms = this.catalog.terms(offering, plan, offering.pricingModel === 'HOURLY' ? { estimatedHours: '1' } :
      offering.pricingModel === 'CUSTOM_QUOTE' ? { baseAmount: '0' } : {});
    return {
      businessType: offering.type, currency: terms.currency, title: plan ? offering.title + ' ? ' + plan.title : offering.title,
      pricing: terms.pricingKind === 'HOURLY' ? 'HOURLY' : terms.pricingKind === 'CUSTOM_QUOTE' ? 'NEGOTIATED' : 'FIXED',
      rate: terms.hourlyRate ?? D(terms.baseAmount).plus(terms.registrationFee).toFixed(2),
      discount: terms.discountType && terms.discountValue ? { type: terms.discountType, value: terms.discountValue } : null,
      noPayable: terms.pricingKind === 'FREE' || terms.pricingKind === 'STIPEND_BASED',
      taxMode: terms.taxTreatment, taxRate: terms.taxRate ?? null,
      catalog: terms.catalogSnapshot, stipendAmount: terms.stipendAmount, stipendFrequency: terms.stipendFrequency,
    };
  }

  private async line(tx: Tx, actor: Actor, fields: Record<string, unknown>, key: string, index: number,
    currency: string, tax: QuotationTaxService, authorize: (permission: string) => Promise<void>, old?: QuotationItem) {
    const source = choice(fields.source ?? 'CUSTOM', itemSources, 'item source');
    const offeringId = optionalId(fields.offeringId), planId = optionalId(fields.planId);
    if ((source === 'CATALOG') !== Boolean(offeringId) || (!offeringId && planId)) bad('catalog source and plan');
    const oldInput = old && storedInput(old);
    const sameSource = oldInput?.source === source && old?.offeringId === offeringId && old?.planId === planId;
    const sourceSnapshot = sameSource && old?.sourceSnapshot ? old.sourceSnapshot as unknown as PriceSource :
      offeringId ? await this.catalogSource(tx, actor, offeringId, planId) : null;
    if (sourceSnapshot && sourceSnapshot.currency !== currency) bad('item currency matching the quotation');
    const pricing = choice(fields.pricing ?? sourceSnapshot?.pricing ?? 'FIXED', pricingMethods, 'pricing method');
    const quantity = decimal(fields.quantity ?? '1', 'positive quantity or estimated hours', 4, '9999999999.9999').toString();
    if (D(quantity).lte(0) || (pricing === 'FIXED' || pricing === 'NEGOTIATED') && !D(quantity).eq(1))
      bad('quantity for the pricing method');
    const duration = fields.duration == null || fields.duration === '' ? null : decimal(fields.duration, 'duration', 4, '99999999.9999').toString();
    if ((pricing === 'DURATION' ? !duration || D(duration).lte(0) : duration !== null)) bad('positive duration for duration-based items');
    const noPayable = source === 'FREE' || Boolean(sourceSnapshot?.noPayable);
    const rate = decimal(fields.rate ?? sourceSnapshot?.rate ?? (noPayable ? '0' : undefined), 'item rate', 4, amountLimit).toString();
    const discount = fields.discount === undefined ? sourceSnapshot?.discount ?? null : readDiscount(fields.discount);
    if (!sourceSnapshot && !noPayable && D(rate).gt(0) && fields.taxMode === undefined && !fields.taxCodeId)
      bad('explicit tax treatment for a payable custom item');
    const mode = choice(fields.taxMode ?? sourceSnapshot?.taxMode ?? 'NONE', taxModes, 'price treatment');
    const taxCodeId = optionalId(fields.taxCodeId);
    if (noPayable && (!D(rate).isZero() || discount || mode !== 'NONE' || taxCodeId)) bad('zero payable on free and stipend items');
    const previousRate = sameSource ? oldInput?.rate : sourceSnapshot?.rate;
    if ((previousRate !== undefined && !D(previousRate).eq(rate)) ||
        (sourceSnapshot && pricing !== (sameSource ? oldInput?.pricing : sourceSnapshot.pricing)) ||
        (sourceSnapshot?.taxMode !== 'NONE' && sourceSnapshot?.taxRate && mode === 'NONE' && oldInput?.taxMode !== 'NONE'))
      await authorize(p.rate);
    if (JSON.stringify(discount) !== JSON.stringify(sameSource ? oldInput?.discount ?? null : sourceSnapshot?.discount ?? null))
      await authorize(p.discount);
    const addressed = await tax.resolve(taxCodeId, mode, mode === 'NONE' ? null : sourceSnapshot?.taxRate);
    if (sourceSnapshot?.taxRate && addressed.components.length && !D(sourceSnapshot.taxRate)
        .eq(addressed.components.reduce((n, component) => n.plus(component.rate), D())) &&
        (old?.taxVersionId !== addressed.versionId || !sameSource)) await authorize(p.rate);
    const optional = optionalBool(fields.optional);
    if (!optional && fields.selected === false) bad('selection of a required item');
    const data: ItemInput = { key, source, pricing,
      description: requiredText(fields.description ?? sourceSnapshot?.title, 'item description', 1000),
      unit: requiredText(fields.unit ?? (pricing === 'HOURLY' ? 'hour' : 'item'), 'unit', 32),
      quantity, rate, duration, discount, optional, selected: !optional || optionalBool(fields.selected),
      sacHsn: nullableText(fields.sacHsn, 'SAC or HSN', 8, /^\d{4,8}$/) ?? null,
      offeringId, planId, sortOrder: integer(fields.sortOrder ?? index, 'display order', 0, 9999),
      taxMode: mode, taxCodeId: addressed.codeId,
    };
    return { line: { ...data, tax: addressed }, input: data, sourceSnapshot, tax: addressed };
  }

  private async fromDeal(deal: Deal, currency: string, tax: QuotationTaxService): Promise<NormalizedLine[]> {
    if (currency !== deal.currency) bad('currency matching the Deal snapshot');
    const noPayable = ['FREE', 'STIPEND_BASED'].includes(deal.pricingKind);
    const isHourly = deal.pricingKind === 'HOURLY' && Boolean(deal.hourlyRate && deal.estimatedHours);
    const sourceSnapshot: PriceSource = {
      businessType: (deal.catalogSnapshot as { businessType?: BusinessType }).businessType ?? 'CUSTOM',
      title: deal.title, pricing: isHourly ? 'HOURLY' : 'FIXED',
      rate: (isHourly ? deal.hourlyRate! : deal.baseAmount).toString(), currency,
      discount: deal.discountType && deal.discountValue ? { type: deal.discountType, value: deal.discountValue.toString() } : null,
      noPayable, taxMode: deal.taxTreatment, taxRate: deal.taxRate?.toString() ?? null,
      catalog: deal.catalogSnapshot as Prisma.InputJsonValue, stipendAmount: deal.stipendAmount?.toString(),
      stipendFrequency: deal.stipendFrequency,
    };
    // Imported lines retain the Deal rate and estimated hours separately.
    const addressed = await tax.resolve(null, sourceSnapshot.taxMode, sourceSnapshot.taxRate);
    const base: ItemInput = { key: 'deal-base', source: 'CATALOG', pricing: sourceSnapshot.pricing,
      description: deal.title, unit: isHourly ? 'hour' : 'item', rate: sourceSnapshot.rate,
      quantity: isHourly ? deal.estimatedHours!.toString() : '1', duration: null, sacHsn: null,
      discount: null, optional: false, selected: true, taxMode: addressed.mode, taxCodeId: addressed.codeId,
      offeringId: deal.serviceOfferingId, planId: deal.offeringPlanId, sortOrder: 0 };
    const attach = (input: ItemInput): NormalizedLine => ({ input, sourceSnapshot, tax: addressed, line: { ...input, tax: addressed } });
    const lines = [attach(base)];
    if (deal.registrationFee.gt(0)) lines.push(attach({ ...base, key: 'deal-fee', source: 'CHARGE', pricing: 'FIXED',
      description: 'Deal registration charge', unit: 'item', quantity: '1', rate: deal.registrationFee.toString(),
      offeringId: null, planId: null, sortOrder: 1 }));
    return lines;
  }
}

export function itemData(revisionId: string, value: NormalizedLine): Prisma.QuotationItemUncheckedCreateInput {
  const { input, tax, sourceSnapshot } = value;
  const { key, sortOrder, offeringId, planId, quantity, rate, duration, selected, optional } = input;
  return { revisionId, key, sortOrder, offeringId, planId, taxVersionId: tax.versionId, quantity, rate, duration,
    selected, optional, input, taxSnapshot: tax, ...(sourceSnapshot ? {
      sourceSnapshot: JSON.parse(JSON.stringify(sourceSnapshot)) as Prisma.InputJsonValue,
    } : {}) };
}
