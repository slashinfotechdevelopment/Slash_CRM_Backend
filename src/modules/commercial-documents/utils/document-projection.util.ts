import type { CommercialType } from './document-template-config.util';

export const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
export const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
export const string = (value: unknown) => typeof value === 'string' ? value : '';
export const safe = (value: unknown) => string(value).replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] ?? char));
const pick = <K extends string>(value: unknown, keys: readonly K[]): Record<K, string> =>
  Object.fromEntries(keys.map(key => [key, string(record(value)[key])])) as Record<K, string>;
const addressKeys = ['line1', 'line2', 'city', 'region', 'state', 'postalCode', 'country'];

export function documentProjection(value: unknown, type: CommercialType) {
  const source = record(value), organization = record(source.organization), recipient = record(source.recipients);
  const terms = record(source.terms), totals = record(record(source.totals).selected);
  const selected = list(record(source.totals).selectedOptionalKeys).map(string);
  const lines = new Map(list(totals.items).map(row => [string(record(row).key), record(row)]));
  const items = list(source.items).map(entry => {
    const item = record(record(entry).item), key = string(item.key), amount = lines.get(key);
    return { ...pick(item, ['key', 'description', 'quantity', 'unit', 'rate', 'duration', 'sacHsn']), optional: item.optional === true,
      selected: item.optional !== true || selected.includes(key), discount: pick(item.discount, ['type', 'value']),
      amounts: pick(amount, ['grandTotal', 'net', 'tax', 'itemDiscount', 'overallDiscount']),
      gst: list(amount?.components).map(row => pick(row, ['kind', 'rate', 'amount'])) };
  });
  const sections = list(source.sections).map(entry => {
    const block = record(entry);
    return { type: string(block.type), text: string(block.text),
      values: list(block.values).map(string), rows: list(block.rows).map(row => list(row).map(string)) };
  });
  return { type, documentLabel: string(source.documentLabel), placeOfSupply: string(source.placeOfSupply),
    rounding: string(source.rounding), signatory: string(source.signatory), originalDocument: string(source.originalDocument), originalIssueDate: string(source.originalIssueDate),
        statutoryStatement: string(source.statutoryStatement), bankDetails: string(source.bankDetails),
    footerNote: string(source.footerNote), supplyDate: string(source.supplyDate), subject: string(source.subject), number: string(source.number), revision: string(source.revisionLabel),
    date: string(source.quotationDate ?? source.proposalDate), validUntil: string(source.validUntil),
    currency: string(source.currency), organization: { ...pick(organization, ['displayName', 'legalName', 'gstin']),
      addresses: list(organization.addresses).map(row => pick(row, addressKeys)) },
    client: pick(source.client, ['displayName', 'legalName', 'gstin']),
    contact: pick(recipient.contact, ['name', 'fullName', 'firstName', 'lastName', 'designation']),
    address: pick(recipient.address, addressKeys), items, sections,
    totals: pick(totals, ['gross', 'itemDiscount', 'overallDiscount', 'net', 'tax', 'grandTotal']),
    terms: { ...pick(terms, ['warranty', 'deliveryTerms', 'commercialTerms', 'termsAndConditions', 'terms', 'customerNotes', 'notes', 'exclusions']),
      configured: pick(terms.configuredTerms, ['name', 'description']), final: pick(terms.finalPayment, ['kind', 'date', 'notes', 'description', 'instructions']),
      payment: pick(record(source.totals).payment, ['advance', 'final']) },
    quotationReference: pick(source.quotationReference, ['number', 'revisionLabel', 'currency', 'grandTotal']),
  };
}
export type DocumentView = ReturnType<typeof documentProjection>;
