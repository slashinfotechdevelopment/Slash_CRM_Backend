import { ConflictException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { list, record, string } from '../../commercial-documents/utils/document-projection.util';
import { hash } from '../../commercial-documents/services/issued-documents.service';
import { records } from '../../commercial-engagement/utils/acceptance-values.util';
import { D, amountLimit, fixed, rounded } from '../../quotations/utils/quotation-calculation.util';
import { bad, decimal, requiredText } from '../../settings/utils/settings-input.util';

export const json = (value: unknown): Prisma.InputJsonObject => JSON.parse(JSON.stringify(value));
export const digest = (value: unknown) => hash(records(json(value)));
export const money = (value: unknown) => D(decimal(value, 'billing amount', 2, amountLimit));
export const inr = (value: unknown) => {
  if (value !== 'INR') bad('INR billing currency');
  return value;
};
export const billingKey = (key: unknown) => requiredText(key, 'idempotency key', 64, /^[a-zA-Z0-9_-]{8,64}$/);
export const adjustment = (kind: string) => ['CREDIT_NOTE', 'DEBIT_NOTE'].includes(kind);
export const statutory = (kind: string) => ['INVOICE', 'BILL_OF_SUPPLY', 'CREDIT_NOTE', 'DEBIT_NOTE'].includes(kind);
export const available = (line: { total: Prisma.Decimal; reserved: Prisma.Decimal; billed: Prisma.Decimal; reduction: Prisma.Decimal }) =>
  D(line.total).minus(line.reserved).minus(line.billed).minus(line.reduction);

type Gst = { kind: string; rate: string; amount: string };

export function acceptedLine(item: unknown, amounts: unknown, gst: unknown, tax: unknown) {
  const source = record(item), values = record(amounts), treatment = record(tax);
  const net = money(values.net), total = money(values.grandTotal), taxAmount = money(values.tax);
  const parts: Gst[] = list(gst).map(entry => {
    const row = record(entry);
    return { kind: string(row.kind), rate: string(row.rate), amount: fixed(money(row.amount)) };
  });
  if (!net.plus(taxAmount).eq(total) || (parts.length && !parts.reduce((sum, row) => sum.plus(row.amount), D()).eq(taxAmount)))
    throw new ConflictException('The source amounts do not reconcile.');
  return { description: requiredText(source.description, 'commercial description', 12000),
    unit: string(source.unit), quantity: string(source.quantity) || '1', rate: string(source.rate) || fixed(net),
    sacHsn: string(source.sacHsn), pricing: string(source.pricing), net: fixed(net), tax: fixed(taxAmount), total: fixed(total),
    itemDiscount: fixed(money(values.itemDiscount ?? '0')), overallDiscount: fixed(money(values.overallDiscount ?? '0')),
    gst: parts, taxTreatment: json(treatment) };
}

export function apportion(total: Prisma.Decimal, weights: Prisma.Decimal[]) {
  const target = total.mul(100);
  const denominator = weights.reduce((sum, value) => sum.plus(value), D());
  if (denominator.eq(0)) return weights.map(() => D());
  const portions = weights.map((weight, index) => {
    const exact = target.mul(weight).div(denominator);
    return { index, cents: exact.floor(), remainder: exact.minus(exact.floor()) };
  });
  const extra = target.minus(portions.reduce((sum, row) => sum.plus(row.cents), D())).toNumber();
  const ranked = [...portions].sort((a, b) => b.remainder.cmp(a.remainder) || a.index - b.index);
  for (const row of ranked.slice(0, extra)) row.cents = row.cents.plus(1);
  return portions.map(row => row.cents.div(100));
}

export function sliceLine(snapshot: unknown, start: Prisma.Decimal, end: Prisma.Decimal) {
  const source = record(snapshot);
  const original = money(source.total);
  if (original.lte(0) || start.lt(0) || end.lte(start) || end.gt(original)) bad('billable line allocation');
  const components = list(source.gst).map(entry => record(entry));
  const net = money(source.net), tax = money(source.tax);
  if (tax.gt(0) && !components.length) throw new ConflictException('This source requires tax component evidence before billing.');
  const amounts = [net, ...components.map(component => money(component.amount))];
  const cumulative = (position: Prisma.Decimal) => {
    // Reserve rounded tax first. Then divide it by the frozen component weights.
    const taxes = rounded(tax.mul(position).div(original));
    return [position.minus(taxes), ...apportion(taxes, amounts.slice(1))];
  };
  const a = cumulative(start), b = cumulative(end);
  const delta = b.map((value, i) => value.minus(a[i]));
  if (delta.some(value => value.lt(0))) bad('non-monotone tax allocation');
  const portion = end.minus(start);
  const prorate = (value: unknown, scale = 2) => D(string(value) || '0').mul(end).div(original).toDecimalPlaces(scale)
    .minus(D(string(value) || '0').mul(start).div(original).toDecimalPlaces(scale)).toFixed(scale);
  return { description: string(source.description), sacHsn: string(source.sacHsn), unit: string(source.unit),
    quantity: prorate(source.quantity, 6), rate: string(source.rate), net: fixed(delta[0]),
    tax: fixed(portion.minus(delta[0])), total: fixed(portion), itemDiscount: prorate(source.itemDiscount),
    overallDiscount: prorate(source.overallDiscount), taxTreatment: record(source.taxTreatment),
    gst: components.map((component, i) => ({ kind: string(component.kind), rate: string(component.rate), amount: fixed(delta[i + 1]) })) };
}
