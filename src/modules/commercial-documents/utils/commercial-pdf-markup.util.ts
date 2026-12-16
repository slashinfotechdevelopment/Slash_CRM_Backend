import { type DocumentView, safe } from './document-projection.util';
import type { Layout } from './document-template-config.util';

const lines = (object: Record<string, string>) => Object.values(object).filter(Boolean).map(safe).join('<br>');
const date = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) ?
  new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z')) : '';
const section = (title: string, body: string) => body ? '<section><h2>' + title + '</h2>' + body + '</section>' : '';
const field = (label: string, value: string) => value ? '<div><strong>' + label + '</strong> ' + safe(value) + '</div>' : '';
const table = (headings: string[], rows: string[][], descriptionIndex?: number) => '<table>' +
  (descriptionIndex === undefined ? '' : '<colgroup>' + headings.map((_, i) => '<col' +
    (i === descriptionIndex ? ' class="description-column"' : '') + '>').join('') + '</colgroup>') + '<thead><tr>' + headings.map(value => '<th>' + safe(value) + '</th>').join('') +
  '</tr></thead><tbody>' + rows.map(row => '<tr>' + row.map(cell => '<td>' + safe(cell) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';

export function pdfMarkup(v: DocumentView, c: Layout, draft: boolean, logo: string | null) {
  const brand = logo && c.logo !== 'hidden' && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo) ?
    '<img class="logo ' + c.logo + '" alt="" src="' + logo + '">' : '';
  const amount = (text: string, currency = v.currency) => {
    if (!/^\d+(?:\.\d{1,4})?$/.test(text)) return '';
    const [whole, fraction = ''] = text.split('.');
    return currency + ' ' + new Intl.NumberFormat('en-IN').format(BigInt(whole)) + '.' + fraction.padEnd(2, '0');
  };
  const keys = { description: 'Description', quantity: 'Quantity', rate: 'Rate', discount: 'Discount', gst: 'GST', total: 'Total' };
  const rows = v.items.map(item => {
    const values = { description: [item.description, item.sacHsn && 'SAC/HSN ' + item.sacHsn,
      v.documentLabel && item.amounts.net && 'Taxable value ' + amount(item.amounts.net),
      item.optional && (item.selected ? 'Optional · included' : 'Optional · excluded')].filter(Boolean).join('\n'),
      quantity: [item.quantity, item.unit, item.duration].filter(Boolean).join(' '), rate: amount(item.rate),
      discount: [item.amounts.itemDiscount, item.amounts.overallDiscount].filter(s => s && s !== '0.00').map(value => amount(value)).join(' + '),
      gst: item.gst.map(gst => gst.kind + ' ' + gst.rate + '% (' + amount(gst.amount) + ')').join('\n'),
      total: amount(item.amounts.grandTotal) || 'Excluded' };
    return c.columns.map(key => values[key]);
  });
  const final = v.terms.final;
  const due = final.kind === 'COMPLETION' ? 'On completion' : final.kind === 'DELIVERY' ? 'On delivery' :
    final.date ? date(final.date) : v.terms.configured.name;
  const content = v.sections.map(block => {
    const text = safe(block.text);
    if (block.type === 'heading') return '<h3>' + text + '</h3>';
    if (block.type === 'list') return '<ul>' + block.values.map(value => '<li>' + safe(value) + '</li>').join('') + '</ul>';
    if (block.type === 'table') return table(block.rows[0] ?? [], block.rows.slice(1));
    return '<p>' + text + '</p>';
  }).join('');
  const blocks = {
    company: '<header class="' + c.header + '">' + brand + '<h2>' + safe(v.organization.displayName || v.organization.legalName) +
            '</h2>' + (v.documentLabel && v.organization.displayName !== v.organization.legalName ? field('Legal name', v.organization.legalName) : '') +
      field('GSTIN', v.organization.gstin) + v.organization.addresses.map(lines).join('<br>') + '</header>',
    customer: section('Prepared for', lines(v.client) + (lines(v.contact) ? '<br>' + lines(v.contact) : '') +
      (lines(v.address) ? '<br>' + lines(v.address) : '')),
    subject: '<h1>' + safe(v.subject) + '</h1><div class="meta">' +
      field(v.documentLabel || (v.type === 'QUOTATION' ? 'Quotation' : v.type === 'CHANGE_ORDER' ? 'Change Order' : 'Proposal'), draft ? 'Draft' : [v.number, v.revision].filter(Boolean).join(' · ')) +
      field('Date', date(v.date)) + field('Valid through', date(v.validUntil)) + field('Place of supply', v.placeOfSupply) + field('Supply date', date(v.supplyDate)) +
      field('Original document', v.originalDocument) + field('Original issue date', date(v.originalIssueDate)) + field('', v.statutoryStatement) + '</div>',
    items: rows.length ? section('Commercial items', table(c.columns.map(key => keys[key]), rows, c.columns.indexOf('description'))) : '',
    totals: section('Totals', field('Subtotal', amount(v.totals.gross)) + field('Line discounts', amount(v.totals.itemDiscount)) +
      field('Overall discount', amount(v.totals.overallDiscount)) + field('Taxable total', amount(v.totals.net)) +
      field('GST total', amount(v.totals.tax)) + field('Rounding adjustment', v.rounding) + field('Grand total', amount(v.totals.grandTotal))),
    payment: section('Payment', field('Advance', amount(v.terms.payment.advance)) + field('Final payment', amount(v.terms.payment.final)) +
      field('Final payment due', due) + lines({ notes: final.notes, description: final.description || v.terms.configured.description,
        instructions: final.instructions }) + (v.bankDetails ? section('Bank details', lines({ details: v.bankDetails })) : '')),
    content: content + (v.quotationReference.number ? section('Illustrative commercial reference',
      field('Quotation', [v.quotationReference.number, v.quotationReference.revisionLabel].filter(Boolean).join(' · ')) +
      field('Offered amount', amount(v.quotationReference.grandTotal, v.quotationReference.currency))) : ''),
    terms: section('Terms and conditions', lines({ commercial: v.terms.commercialTerms,
      terms: v.terms.termsAndConditions || v.terms.terms, delivery: v.terms.deliveryTerms, warranty: v.terms.warranty }) +
      field('Exclusions', v.terms.exclusions)),
    notes: section('Customer notes', lines({ notes: v.terms.customerNotes || v.terms.notes })),
    signature: (c.signatory || v.signatory) ? section('Authorization', '<p>' + safe(v.signatory || c.signatory) + '</p>') : '',
  };
  const { top, right, bottom, left } = c.margins;
  return '<!doctype html><html lang="en"><meta charset="utf-8"><title>' + safe(v.subject) + '</title><style>' +
    '@page{size:A4 ' + c.orientation + ';margin:' + [top, right, bottom, left].map(mm => mm + 'mm').join(' ') + '}' +
    '*{box-sizing:border-box}body{font:' + c.fontSize + 'pt "' + c.font + '","Nirmala UI",sans-serif;color:#222;overflow-wrap:anywhere}' +
    'header{display:flow-root;padding-bottom:8px}header.rule{border-bottom:2px solid ' + c.primary + '}' +
    '.logo{max-width:155px;max-height:65px;margin:0 14px 6px}.logo.left{float:left}.logo.right{float:right}' +
    'h1,h2,h3{color:' + c.primary + ';break-after:avoid}h1{font-size:23pt}h2{font-size:13pt;margin-bottom:6px}' +
    'section{margin:14px 0}table{width:100%;border-collapse:collapse;table-layout:fixed}thead{display:table-header-group}' +
    'th,td{text-align:left;vertical-align:top;padding:7px;border-bottom:1px solid #cfd8de;white-space:pre-wrap}' +
    'th{background:' + c.secondary + ';font-weight:bold}.description-column{width:36%}' +
    'p{white-space:pre-wrap;orphans:2;widows:2}.meta div{display:inline-block;margin-right:12px}' +
    '.draft{position:fixed;top:45%;left:24%;font-size:70pt;opacity:.13;color:#333;transform:rotate(-25deg);z-index:-1}' +
    '</style><body>' + (draft ? '<div class="draft">DRAFT</div>' : '') + c.sections.map(key => blocks[key]).join('') + (v.footerNote ? '<p>' + safe(v.footerNote) + '</p>' : '') + '</body></html>';
}
