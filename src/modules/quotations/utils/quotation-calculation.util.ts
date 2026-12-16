import { Prisma } from '../../../generated/prisma/client';
import { bad, choice, decimal, object } from '../../settings/utils/settings-input.util';

const Exact = Prisma.Decimal.clone({ precision: 44, rounding: Prisma.Decimal.ROUND_HALF_UP });
export const amountLimit = '99999999999999.99';
export const D = (value: Prisma.Decimal | string | number = 0) => new Exact(value);
export const rounded = (value: Prisma.Decimal) => D(value).toDecimalPlaces(2);
export const fixed = (value: Prisma.Decimal) => rounded(value).toFixed(2);
export const pricingMethods = ['FIXED', 'HOURLY', 'QUANTITY', 'DURATION', 'NEGOTIATED'] as const;
export const itemSources = ['CATALOG', 'CUSTOM', 'CHARGE', 'FREE'] as const;
export const discountTypes = ['FIXED', 'PERCENT'] as const;
export type Discount = { type: typeof discountTypes[number]; value: string };
export type PricingMethod = typeof pricingMethods[number];
export type ItemSource = typeof itemSources[number];
export type Tax = {
  classification: string;
  mode: 'NONE' | 'INCLUSIVE' | 'EXCLUSIVE';
  components: { kind: 'CGST' | 'SGST' | 'IGST'; rate: string }[];
};

export interface CommercialLine {
  key: string;
  source: ItemSource;
  pricing: PricingMethod;
  description: string;
  unit: string;
  quantity: string;
  rate: string;
  duration: string | null;
  sacHsn: string | null;
  discount: Discount | null;
  optional: boolean;
  selected: boolean;
  tax: Tax;
}

export function readDiscount(value: unknown): Discount | null {
  if (value === null || value === undefined) return null;
  const item = object(value, ['type', 'value']);
  const type = choice(item.type, discountTypes, 'discount type');
  return {
    type, value: decimal(item.value, 'discount', type === 'FIXED' ? 2 : 4,
      type === 'PERCENT' ? '100' : amountLimit).toString()
  };
}

function deduction(total: Prisma.Decimal, discount: Discount | null) {
  if (!discount) return D();
  const value = D(discount.value);
  const result = rounded(discount.type === 'PERCENT' ? total.mul(value).div(100) : value);
  if (result.gt(total)) bad('discount larger than its eligible amount');
  return result;
}

// Largest remainder with stable input order when fractional remainders tie.
function allocate(total: Prisma.Decimal, weights: Prisma.Decimal[]) {
  const totalCents = rounded(total).mul(100);
  const sum = weights.reduce((n, w) => n.plus(w), D());
  if (sum.isZero()) return weights.map(() => D());
  const rows = weights.map((weight, index) => {
    const exact = totalCents.mul(weight).div(sum);
    const cents = exact.floor();
    return { index, cents, remainder: exact.minus(cents) };
  });
  const left = totalCents.minus(rows.reduce((n, r) => n.plus(r.cents), D())).toNumber();
  const ranked = [...rows].sort((a, b) => b.remainder.cmp(a.remainder) || a.index - b.index);
  for (const row of ranked.slice(0, left)) row.cents = row.cents.plus(1);
  return rows.map(row => row.cents.div(100));
}

function calculateConfiguration(lines: CommercialLine[], overall: Discount | null) {
  const preTax = lines.map(line => {
    const rate = D(line.rate), quantity = D(line.quantity);
    const gross = rounded(rate.mul(quantity).mul(line.pricing === 'DURATION' ? D(line.duration ?? '0') : 1));
    if (gross.gt(amountLimit)) bad('line amount');
    const discount = deduction(gross, line.discount);
    return { line, gross, discount, eligible: gross.minus(discount) };
  });
  const eligible = preTax.reduce((n, item) => n.plus(item.eligible), D());
  const overallDiscount = deduction(eligible, overall);
  const allocation = allocate(overallDiscount, preTax.map(item => item.eligible));
  const totals = { gross: D(), itemDiscount: D(), net: D(), tax: D(), grandTotal: D() };
  const items = preTax.map(({ line, gross, discount, eligible }, index) => {
    const price = eligible.minus(allocation[index]);
    const rates = line.tax.components.map(component => D(component.rate));
    const rate = rates.reduce((n, component) => n.plus(component), D());
    const tax = rounded(line.tax.mode === 'INCLUSIVE' ? price.mul(rate).div(D(100).plus(rate)) : price.mul(rate).div(100));
    const net = line.tax.mode === 'INCLUSIVE' ? price.minus(tax) : price;
    const grandTotal = net.plus(tax);
    const parts = allocate(tax, rates);
    totals.gross = totals.gross.plus(gross);
    totals.itemDiscount = totals.itemDiscount.plus(discount);
    totals.net = totals.net.plus(net);
    totals.tax = totals.tax.plus(tax);
    totals.grandTotal = totals.grandTotal.plus(grandTotal);
    return {
      key: line.key, gross: fixed(gross), itemDiscount: fixed(discount),
      overallDiscount: fixed(allocation[index]), net: fixed(net), tax: fixed(tax), grandTotal: fixed(grandTotal),
      components: line.tax.components.map((component, i) => ({ ...component, amount: fixed(parts[i]) }))
    };
  });
  if (Object.values(totals).some(value => value.gt(amountLimit))) bad('quotation amount');
  const effectiveDiscount = totals.gross.isZero() ? D() :
    totals.itemDiscount.plus(overallDiscount).mul(100).div(totals.gross).toDecimalPlaces(4);
  return {
    gross: fixed(totals.gross), itemDiscount: fixed(totals.itemDiscount), overallDiscount: fixed(overallDiscount),
    net: fixed(totals.net), tax: fixed(totals.tax), grandTotal: fixed(totals.grandTotal),
    effectiveDiscount: effectiveDiscount.toFixed(4), items
  };
}

export function quotationTotals(lines: CommercialLine[], overall: Discount | null, selection?: readonly string[]) {
  const optional = lines.filter(line => line.optional);
  const required = lines.filter(line => !line.optional);
  const selected = selection === undefined ? optional.filter(line => line.selected).map(line => line.key) : selection;
  if (new Set(selected).size !== selected.length || selected.some(key => !optional.some(line => line.key === key)))
    bad('optional selection');
  const included = lines.filter(line => !line.optional || selected.includes(line.key));
  return {
    required: calculateConfiguration(required, null),
    optional: calculateConfiguration(optional, null),
    selected: calculateConfiguration(included, overall),
    selectedOptionalKeys: [...selected].sort(),
  };
}

export const advances = ['NONE', 'PERCENT', 'FIXED', 'FULL'] as const;
export type Advance = { mode: typeof advances[number]; value: string | null };

export function paymentAmounts(grandTotal: string, advance: Advance) {
  const total = D(grandTotal);
  const value = D(advance.value ?? '0');
  const first = advance.mode === 'NONE' ? D() : advance.mode === 'FULL' ? total :
    advance.mode === 'PERCENT' ? rounded(total.mul(value).div(100)) : value;
  if (first.gt(total)) bad('advance greater than the payable total');
  return { advance: fixed(first), final: fixed(total.minus(first)) };
}

export function profitability(revenue: string, cost: Prisma.Decimal) {
  const sales = D(revenue);
  const profit = sales.minus(cost);
  return {
    netRevenue: fixed(sales), estimatedCost: fixed(cost), estimatedGrossProfit: fixed(profit),
    marginPercent: sales.isZero() ? null : profit.div(sales).mul(100).toDecimalPlaces(2).toFixed(2)
  };
}
