import { bad, choice, integer, nullableText, object, requiredText } from '../../settings/utils/settings-input.util';

export const types = ['QUOTATION', 'PROPOSAL', 'CHANGE_ORDER', 'INVOICE', 'BILL_OF_SUPPLY', 'PROFORMA_INVOICE', 'ADVANCE_REQUEST', 'CREDIT_NOTE', 'DEBIT_NOTE', 'PAYMENT_RECEIPT', 'RECEIPT_VOUCHER', 'REFUND_VOUCHER'] as const;
export type CommercialType = typeof types[number];
export const styles = ['CORPORATE', 'CLASSIC', 'MODERN'] as const;
const sections = ['company', 'customer', 'subject', 'items', 'totals', 'payment', 'content', 'terms', 'notes', 'signature'] as const;
const columns = ['description', 'quantity', 'rate', 'discount', 'gst', 'total'] as const;
const fields = ['style', 'size', 'orientation', 'margins', 'font', 'fontSize', 'primary', 'secondary', 'logo', 'header',
  'footer', 'pageNumbers', 'signatory', 'sections', 'columns'];
type Section = typeof sections[number];

export function builtIn(style: typeof styles[number]) {
  const palettes = {
    CORPORATE: { primary: '#183653', secondary: '#edf3f8', font: 'Arial' },
    CLASSIC: { primary: '#393435', secondary: '#f2efec', font: 'Georgia' },
    MODERN: { primary: '#18584e', secondary: '#eaf5f2', font: 'Segoe UI' },
  };
  return { style, size: 'A4', orientation: 'portrait', margins: { top: 17, right: 15, bottom: 18, left: 15 },
    fontSize: 10, ...palettes[style], logo: 'left', header: 'rule', footer: 'rule', pageNumbers: true,
    signatory: 'Authorized signatory', sections: [...sections], columns: [...columns] };
}

export function configuration(value: unknown, type: CommercialType) {
  const body = object(value, fields);
  const style = choice(body.style, styles, 'layout style');
  const v = { ...builtIn(style), ...body };
  const margins = object(v.margins, ['top', 'right', 'bottom', 'left']);
  const ordered = <T extends string>(value: unknown, allowed: readonly T[], required: readonly T[]) => {
    if (!Array.isArray(value) || value.length > allowed.length) bad('layout order');
    const selected = value.map(entry => choice(entry, allowed, 'layout entry'));
    if (new Set(selected).size !== selected.length || required.some(entry => !selected.includes(entry))) bad('required layout entries');
    return selected;
  };
  const required: Section[] = type !== 'PROPOSAL' ? ['company', 'customer', 'subject', 'items', 'totals', 'payment', 'terms'] :
    ['company', 'customer', 'subject', 'content'];
  if (['INVOICE', 'BILL_OF_SUPPLY', 'CREDIT_NOTE', 'DEBIT_NOTE', 'PAYMENT_RECEIPT', 'RECEIPT_VOUCHER', 'REFUND_VOUCHER'].includes(type)) required.push('signature');
  if (typeof v.pageNumbers !== 'boolean') bad('page numbering');
  return { style, size: choice(v.size, ['A4'], 'page size'), orientation: choice(v.orientation, ['portrait', 'landscape'], 'orientation'),
    margins: { top: integer(margins.top, 'top margin', 12, 32), right: integer(margins.right, 'right margin', 10, 32),
      bottom: integer(margins.bottom, 'bottom margin', 14, 32), left: integer(margins.left, 'left margin', 10, 32) },
    font: choice(v.font, ['Arial', 'Georgia', 'Segoe UI'], 'font'), fontSize: integer(v.fontSize, 'font size', 9, 14),
    primary: requiredText(v.primary, 'primary color', 7, /^#[0-9a-fA-F]{6}$/),
    secondary: requiredText(v.secondary, 'secondary color', 7, /^#[0-9a-fA-F]{6}$/),
    logo: choice(v.logo, ['left', 'right', 'hidden'], 'logo placement'), header: choice(v.header, ['plain', 'rule'], 'header'),
    footer: choice(v.footer, ['plain', 'rule'], 'footer'), pageNumbers: v.pageNumbers,
    signatory: nullableText(v.signatory, 'signatory', 160) ?? null,
    sections: ordered(v.sections, sections, required), columns: ordered(v.columns, columns, type !== 'PROPOSAL' ? columns : []) };
}
export type Layout = ReturnType<typeof configuration>;
