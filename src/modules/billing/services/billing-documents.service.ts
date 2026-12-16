import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { BillingInvoice } from '../../../generated/prisma/client';
import { CommercialPdfService } from '../../commercial-documents/services/commercial-pdf.service';
import { DocumentTemplatesService } from '../../commercial-documents/services/document-templates.service';
import { list, record, string } from '../../commercial-documents/utils/document-projection.util';
import { hash, IssuedDocumentsService, pdfFile } from '../../commercial-documents/services/issued-documents.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { D, fixed } from '../../quotations/utils/quotation-calculation.util';
import { previewDay } from '../../settings/documents/services/document-numbering.service';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { BillingAccessService, billingAudit, p } from './billing-access.service';
import { BillingDocumentSettingsService } from './billing-document-settings.service';
import { digest, json } from '../utils/billing-values.util';

const select = { invoiceId: true, state: true, sha256: true } as const;

@Injectable()
export class BillingDocumentsService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: BillingAccessService,
    private readonly templates: DocumentTemplatesService, private readonly pdf: CommercialPdfService,
    private readonly commercial: IssuedDocumentsService, private readonly settings: BillingDocumentSettingsService) {}

  async queue(tx: Tx, row: BillingInvoice, issuance: ReturnType<typeof import('../utils/billing-supply.util').issuedSupply>) {
    const version = await this.templates.select(tx, row.kind);
    const settings = await this.settings.snapshot(tx);
    await tx.billingPdf.create({ data: { invoiceId: row.id, state: 'PENDING',
      layout: json({ templateVersionId: version.id, version: version.version, configuration: version.configuration, settings, issuance }) } });
  }

  async preview(actor: Actor, id: string, template?: string) {
    const data = await this.txs.db.$transaction(async tx => {
      const row = await this.access.invoice(tx, actor, idText(id), p.download);
      if (!['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED'].includes(row.status))
        throw new ConflictException('Use the issued PDF for a finalized document.');
      const layout = await this.templates.previewLayout(tx, row.kind, template);
      return { row, layout, settings: await this.settings.snapshot(tx) };
    });
    return this.commercial.draft(data.row.kind, this.printable(data.row, data.settings), data.layout, data.settings.logo);
  }

  async render(actor: Actor, id: string) {
    const invoice = await this.txs.db.$transaction(tx => this.access.invoice(tx, actor, idText(id), p.download));
    if (invoice.status !== 'ISSUED') throw new ConflictException('Only issued documents can enter the render queue.');
    const now = new Date(), lease = randomBytes(32).toString('hex');
    const taken = await this.txs.db.billingPdf.updateMany({ where: { invoiceId: id,
      OR: [{ state: { in: ['PENDING', 'FAILED'] } }, { state: 'RENDERING', leaseUntil: { lt: now } }] },
      data: { state: 'RENDERING', lease, leaseUntil: new Date(now.getTime() + 90000) } });
    if (taken.count) {
      try {
        const row = await this.txs.db.billingPdf.findFirstOrThrow({ where: { invoiceId: id, lease } });
        const layout = record(row.layout);
                const settings = record(layout.settings);
        const bytes = await this.pdf.render(invoice.kind, this.printable(invoice, settings, layout.issuance), layout.configuration, false, string(settings.logo) || null);
        await this.txs.write(async tx => {
          const updated = await tx.billingPdf.updateMany({ where: { invoiceId: id, lease, state: 'RENDERING' },
            data: { state: 'READY', lease: null, leaseUntil: null, bytes: Uint8Array.from(bytes), sha256: hash(bytes) } });
          if (updated.count) await billingAudit(tx, actor, 'BillingInvoice', id, 'PDF_READY', { sha256: hash(bytes) });
        });
      } catch {
        await this.txs.db.billingPdf.updateMany({ where: { invoiceId: id, lease, state: 'RENDERING' },
          data: { state: 'FAILED', lease: null, leaseUntil: null } });
      }
    }
    return this.txs.db.billingPdf.findUniqueOrThrow({ where: { invoiceId: id }, select });
  }

  private printable(row: BillingInvoice, settings: Record<string, unknown>, issuance?: unknown) {
    const base = forCustomer(row);
    return { ...base, supplyDate: string(record(issuance).supplyOn), bankDetails: this.settings.bankText(settings.bank),
      footerNote: string(settings.footer), signatory: base.signatory || string(settings.signatory) };
  }

  file(actor: Actor, id: string) {
    return this.txs.db.$transaction(async tx => {
      const row = await this.access.invoice(tx, actor, idText(id), p.download);
      return this.verifiedFile(tx, row);
    });
  }

  async verifiedFile(tx: Tx, row: BillingInvoice) {
    const pdf = await tx.billingPdf.findUnique({ where: { invoiceId: row.id } });
    if (!row.issuedAt || pdf?.state !== 'READY' || !pdf.bytes || !pdf.sha256 || hash(Buffer.from(pdf.bytes)) !== pdf.sha256)
      throw new NotFoundException('Verified billing PDF is unavailable.');
    return pdfFile(pdf.bytes, row.number ?? 'billing-document');
  }
}

export const labels = {
  INVOICE: 'Tax Invoice', BILL_OF_SUPPLY: 'Bill of Supply', PROFORMA_INVOICE: 'Proforma Invoice',
  ADVANCE_REQUEST: 'Advance Payment Request', CREDIT_NOTE: 'Credit Note', DEBIT_NOTE: 'Debit Note',
} as const;

export function forCustomer(row: BillingInvoice) {
  if (digest(row.financial) !== row.financialHash) throw new ConflictException('Financial snapshot integrity check failed.');
  const source = record(row.financial);
  const terms = record(source.configuredTerms);
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata',
        year: 'numeric', month: '2-digit', day: '2-digit' });
  const date = row.issuedAt ? formatter.format(row.issuedAt) : previewDay(undefined);
  const originalIssued = new Date(string(source.originalIssuedAt));
  const originalIssueDate = Number.isFinite(originalIssued.getTime()) ? formatter.format(originalIssued) : '';
  const items = list(source.lines).map((value, index) => {
    const item = record(value);
    return { key: String(index + 1), description: string(item.description), quantity: string(item.quantity), unit: string(item.unit),
      rate: string(item.rate), sacHsn: string(item.sacHsn), net: string(item.net), tax: string(item.tax), total: string(item.total),
      itemDiscount: string(item.itemDiscount), overallDiscount: string(item.overallDiscount),
      components: list(item.gst).map(part => ({ kind: string(record(part).kind), rate: string(record(part).rate), amount: string(record(part).amount) })) };
  });
  const gross = fixed(D(string(source.net)).plus(string(source.itemDiscount) || '0').plus(string(source.overallDiscount) || '0'));
    const label = source.taxEffect === 'COMMERCIAL_ONLY' ? 'Commercial Credit Note' : labels[row.kind];
  return { subject: label, documentLabel: label, number: row.number, quotationDate: date, currency: 'INR',
    organization: source.organization, client: source.client, recipients: { address: source.address },
        placeOfSupply: [string(record(source.address).state), string(source.place)].filter(Boolean).join(' / '),
    originalDocument: string(source.originalNumber), originalIssueDate,
    rounding: string(source.rounding), statutoryStatement: source.taxEffect === 'COMMERCIAL_ONLY' ? 'Commercial adjustment. GST remains unchanged.' : row.kind === 'INVOICE' ? 'Reverse charge: No' :
      row.kind === 'PROFORMA_INVOICE' || row.kind === 'ADVANCE_REQUEST' ? 'For payment request purposes only' : '',
    signatory: string(record(source.organization).authorizedContact),
    items: items.map(item => ({ item })),
    totals: { selected: { gross, itemDiscount: source.itemDiscount, overallDiscount: source.overallDiscount,
      net: source.net, tax: source.tax, grandTotal: source.total,
      items: items.map(item => ({ ...item, grandTotal: item.total })) } },
    terms: { configuredTerms: terms, finalPayment: { date: source.dueOn ?? '', notes: source.publicTerms ?? '' } },
  };
}
