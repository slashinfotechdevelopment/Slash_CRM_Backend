import { previewDay } from '../../settings/documents/services/document-numbering.service';
import { bad, choice, dateOnly, decimal, integer, nullableText, object, requiredText } from '../../settings/utils/settings-input.util';
import { advances, amountLimit, type Advance } from './quotation-calculation.util';

export const optionalId = (value: unknown) => value == null || value === '' ? null :
  requiredText(value, 'identifier', 30, /^[A-Za-z0-9_-]+$/);
export const id = (value: unknown) => optionalId(value) ?? bad('identifier');
export const day = (date: Date) => date.toISOString().slice(0, 10);
export const quoteFields = ['subject', 'quotationDate', 'validityDays', 'currency', 'contactId', 'addressId', 'preparedById',
  'customerReference', 'notes', 'internalNotes', 'terms', 'exclusions', 'advance', 'finalPayment',
  'supplyKind', 'placeState', 'eligibilityReference', 'overallDiscount', 'items'] as const;
export const createFields = [...quoteFields, 'dealId', 'leadId', 'clientId', 'departmentId', 'assignedToId'];
export const businessTypes = ['DEVELOPMENT', 'COURSE', 'INTERNSHIP', 'CUSTOM'] as const;
export type BusinessType = typeof businessTypes[number];
export const finalKinds = ['COMPLETION', 'DELIVERY', 'DATE', 'CONFIGURED'] as const;
export type FinalPayment = { kind: typeof finalKinds[number]; date: string | null; termsId: string | null };

export function quoteDate(body: Record<string, unknown>) {
  const quotationDate = dateOnly(body.quotationDate ?? previewDay(undefined), 'quotation date');
  if (day(quotationDate).slice(0, 4) < '1001' || day(quotationDate).slice(0, 4) > '9998') bad('quotation year');
  const validityDays = integer(body.validityDays ?? 30, 'validity days', 1, 730);
  const validUntil = new Date(quotationDate);
  validUntil.setUTCDate(validUntil.getUTCDate() + validityDays);
  return { quotationDate, validityDays, validUntil };
}

const currencies = new Set(Intl.supportedValuesOf('currency'));
export function currencyCode(input: unknown) {
  const currency = requiredText(input, 'currency', 3, /^[A-Za-z]{3}$/).toUpperCase();
  if (!currencies.has(currency)) bad('currency');
  return currency;
}

export function readAdvance(input: unknown): Advance {
  const body = object(input, ['mode', 'value']);
  const mode = choice(body.mode, advances, 'advance type');
  if (mode === 'NONE' || mode === 'FULL') {
    if (body.value != null) bad('advance value');
    return { mode, value: null };
  }
  return { mode, value: decimal(body.value, 'advance value', 2, mode === 'PERCENT' ? '100' : amountLimit).toFixed(2) };
}

export function readFinal(input: unknown, quotationDate: Date): FinalPayment {
  const body = object(input, ['kind', 'date', 'termsId']);
  const kind = choice(body.kind, finalKinds, 'final payment term');
  const date = kind === 'DATE' ? dateOnly(body.date, 'final payment date') : null;
  if (date && date < quotationDate) bad('final payment date before quotation date');
  if ((!date && body.date != null) || (kind !== 'CONFIGURED' && body.termsId != null)) bad('final payment fields');
  return { kind, date: date ? day(date) : null, termsId: kind === 'CONFIGURED' ? id(body.termsId) : null };
}

export function textTerms(body: Record<string, unknown>) {
  const note = (key: string, max: number) => nullableText(body[key], key, max) ?? null;
  return { customerReference: note('customerReference', 120), notes: note('notes', 8000),
    internalNotes: note('internalNotes', 8000), terms: note('terms', 12000), exclusions: note('exclusions', 8000) };
}
