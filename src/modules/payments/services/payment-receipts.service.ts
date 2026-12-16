import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Prisma } from '../../../generated/prisma/client';
import { DocumentType, ReceiptKind } from '../../../generated/prisma/enums';
import { CommercialPdfService } from '../../commercial-documents/services/commercial-pdf.service';
import type { CommercialType } from '../../commercial-documents/utils/document-template-config.util';
import { list, record, string } from '../../commercial-documents/utils/document-projection.util';
import { DocumentTemplatesService } from '../../commercial-documents/services/document-templates.service';
import { hash, IssuedDocumentsService, pdfFile } from '../../commercial-documents/services/issued-documents.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { DocumentNumberingService } from '../../settings/documents/services/document-numbering.service';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { istDateStr } from '../guards/financial-periods.guard';
import { PaymentAccessService } from './payment-access.service';
import { pp, paymentAudit } from '../repositories/payment-audit.repository';
import { digest, fixed, json } from '../utils/payment-values.util';

const labels: Record<string, string> = {
  PAYMENT_RECEIPT: 'Payment Receipt',
  RECEIPT_VOUCHER: 'GST Receipt Voucher',
  REFUND_VOUCHER: 'GST Refund Voucher',
};

@Injectable()
export class PaymentReceiptsService {
  constructor(
    private readonly txs: QuotationTransactionsService,
    private readonly access: PaymentAccessService,
    private readonly numbers: DocumentNumberingService,
    private readonly templates: DocumentTemplatesService,
    private readonly pdf: CommercialPdfService,
    private readonly issued: IssuedDocumentsService,
  ) {}

  async issueForConfirmedPayment(tx: Tx, actor: Actor | { sub: string }, payment: Prisma.PaymentRecordGetPayload<{}>) {
    const gst = record(payment.gstAdvanceSnapshot);
    const isVoucher = payment.kind === 'ADVANCE_RECEIPT' && gst.applicable === true;
    const kind = isVoucher ? ReceiptKind.RECEIPT_VOUCHER : ReceiptKind.PAYMENT_RECEIPT;
    const docType: 'PAYMENT_RECEIPT' | 'RECEIPT_VOUCHER' = isVoucher ? 'RECEIPT_VOUCHER' : 'PAYMENT_RECEIPT';
    const existing = await tx.paymentReceipt.findFirst({
      where: { paymentId: payment.id, kind },
      include: { pdf: { select: { receiptId: true, state: true, sha256: true } } },
    });
    if (existing) return existing;

    const issuedAt = payment.confirmedAt ?? new Date();
    const num = await this.numbers.allocate(tx, docType, 'payment-' + payment.id + '-' + docType.toLowerCase(), issuedAt);
    if (docType === DocumentType.RECEIPT_VOUCHER) {
      if (!/^[A-Za-z0-9/-]{1,16}$/.test(num.number)) {
        throw new ConflictException('Configure a Receipt Voucher prefix yielding at most 16 characters.');
      }
      if (!gst.supplierGstin || !gst.placeOfSupply || !gst.sacCode || !gst.description) {
        throw new ConflictException('Mandatory CGST Rule 50 fields are incomplete for Receipt Voucher issuance.');
      }
    }

    const snap = await this.buildReceiptSnapshot(payment, docType, num.number, issuedAt, null);
    const version = await this.templates.select(tx, docType);
    const docSettings = await this.settingsSnapshot(tx);

    const receipt = await tx.paymentReceipt.create({
      data: {
        kind,
        paymentId: payment.id,
        clientId: payment.clientId,
        number: num.number,
        issuedAt,
        snapshot: snap,
        snapshotHash: digest(snap),
      },
    });
    await tx.receiptPdf.create({
      data: {
        receiptId: receipt.id,
        state: 'PENDING',
        layout: json({ templateVersionId: version.id, version: version.version, configuration: version.configuration, settings: docSettings }),
      },
    });
    await paymentAudit(tx, actor, 'PaymentReceipt', receipt.id, 'ISSUE_RECEIPT', { kind, number: num.number, paymentId: payment.id });
    return receipt;
  }

  async issueRefundVoucher(
    tx: Tx,
    actor: Actor,
    refund: Prisma.PaymentRefundGetPayload<{}>,
    payment: Prisma.PaymentRecordGetPayload<{}>,
    refundGst: Prisma.InputJsonObject,
  ) {
    const existing = await tx.paymentReceipt.findFirst({ where: { refundId: refund.id, kind: ReceiptKind.REFUND_VOUCHER } });
    if (existing) return existing;

    const issuedAt = refund.confirmedAt ?? new Date();
    const num = await this.numbers.allocate(tx, DocumentType.REFUND_VOUCHER, 'refund-' + refund.id, issuedAt);
    if (!/^[A-Za-z0-9/-]{1,16}$/.test(num.number)) {
      throw new ConflictException('Configure a Refund Voucher prefix yielding at most 16 characters.');
    }
    if (!string(refundGst.originalReceiptVoucherNumber) || !string(refundGst.originalReceiptVoucherDate) || !string(refundGst.supplierGstin) || !string(refundGst.placeOfSupply)) {
      throw new ConflictException('Mandatory CGST Rule 51 fields are incomplete for Refund Voucher issuance.');
    }

    const snap = await this.buildReceiptSnapshot(payment, DocumentType.REFUND_VOUCHER, num.number, issuedAt, { refund, refundGst });
    const version = await this.templates.select(tx, DocumentType.REFUND_VOUCHER);
    const docSettings = await this.settingsSnapshot(tx);

    const voucher = await tx.paymentReceipt.create({
      data: {
        kind: ReceiptKind.REFUND_VOUCHER,
        paymentId: payment.id,
        refundId: refund.id,
        clientId: payment.clientId,
        number: num.number,
        issuedAt,
        snapshot: snap,
        snapshotHash: digest(snap),
      },
    });
    await tx.receiptPdf.create({
      data: {
        receiptId: voucher.id,
        state: 'PENDING',
        layout: json({ templateVersionId: version.id, version: version.version, configuration: version.configuration, settings: docSettings }),
      },
    });
    await paymentAudit(tx, actor, 'PaymentReceipt', voucher.id, 'ISSUE_REFUND_VOUCHER', { number: num.number, refundId: refund.id });
    return voucher;
  }

  async render(actor: Actor, rawReceiptId: string) {
    const id = idText(rawReceiptId);
    const receipt = await this.txs.db.$transaction(tx => this.accessReceipt(tx, actor, id, pp.view));
    const now = new Date();
    const lease = randomBytes(32).toString('hex');
    const claimed = await this.txs.db.receiptPdf.updateMany({
      where: { receiptId: receipt.id, OR: [{ state: { in: ['PENDING', 'FAILED'] } }, { state: 'RENDERING', leaseUntil: { lt: now } }] },
      data: { state: 'RENDERING', lease, leaseUntil: new Date(now.getTime() + 90000) },
    });
    if (claimed.count) {
      try {
        const pdfRow = await this.txs.db.receiptPdf.findFirstOrThrow({ where: { receiptId: receipt.id, lease } });
        const layout = record(pdfRow.layout);
        const settings = record(layout.settings);
        const printable = this.printable(receipt.snapshot, settings);
        const bytes = await this.pdf.render(receipt.kind as CommercialType, printable, layout.configuration, false, string(settings.logo) || null);
        await this.txs.write(async tx => {
          await tx.receiptPdf.updateMany({
            where: { receiptId: receipt.id, lease, state: 'RENDERING' },
            data: { state: 'READY', lease: null, leaseUntil: null, bytes: Uint8Array.from(bytes), sha256: hash(bytes) },
          });
        });
      } catch {
        await this.txs.db.receiptPdf.updateMany({
          where: { receiptId: receipt.id, lease, state: 'RENDERING' },
          data: { state: 'FAILED', lease: null, leaseUntil: null },
        });
      }
    }
    return this.txs.db.receiptPdf.findUniqueOrThrow({ where: { receiptId: receipt.id }, select: { receiptId: true, state: true, sha256: true } });
  }

  file(actor: Actor, rawReceiptId: string) {
    return this.txs.db.$transaction(async tx => {
      const r = await this.accessReceipt(tx, actor, idText(rawReceiptId), pp.view);
      return this.verifiedFile(tx, r.id, r.number);
    });
  }

  async preview(actor: Actor, rawReceiptId: string, templateId?: string) {
    const data = await this.txs.db.$transaction(async tx => {
      const r = await this.accessReceipt(tx, actor, idText(rawReceiptId), pp.view);
      const layout = await this.templates.previewLayout(tx, r.kind as CommercialType, templateId);
      const settings = await this.settingsSnapshot(tx);
      return { r, layout, settings };
    });
    return this.issued.draft(data.r.kind as CommercialType, this.printable(data.r.snapshot, data.settings), data.layout, string(data.settings.logo) || null);
  }

  async verifiedFile(tx: Tx, receiptId: string, docNumber: string) {
    const pdf = await tx.receiptPdf.findUnique({ where: { receiptId } });
    if (pdf?.state !== 'READY' || !pdf.bytes || !pdf.sha256 || hash(Buffer.from(pdf.bytes)) !== pdf.sha256) {
      throw new NotFoundException('Verified receipt PDF is unavailable. Render the PDF first.');
    }
    return pdfFile(pdf.bytes, docNumber);
  }

  async accessReceipt(tx: Tx, actor: Actor, id: string, permission: string) {
    const filter = await this.access.paymentFilter(tx, actor, permission);
    const row = await tx.paymentReceipt.findFirst({ where: { id, payment: filter } });
    if (!row) throw new NotFoundException('Receipt or voucher not found.');
    return row;
  }

  printable(rawSnapshot: unknown, settings: Record<string, unknown>) {
    const s = record(rawSnapshot);
    return {
      ...s,
      bankDetails: string(settings.bankText) || string(s.bankDetails),
      footerNote: string(settings.footer) || string(s.footerNote),
      signatory: string(s.signatory) || string(settings.signatory),
    };
  }

  private async settingsSnapshot(tx: Tx) {
    const [finance, logo] = await Promise.all([
      tx.organizationFinanceSettings.findUnique({ where: { profileId: 1 }, select: { defaultBankId: true } }),
      this.issued.branding(tx),
    ]);
    const bank = await tx.organizationBankAccount.findFirst({
      where: { ...(finance?.defaultBankId ? { id: finance.defaultBankId } : {}), status: 'ACTIVE' },
      select: { bank: true, branch: true, accountLastFour: true, ifsc: true },
    });
    const bankText = bank
      ? [bank.bank, bank.branch, bank.accountLastFour ? `A/c ****${bank.accountLastFour}` : '', bank.ifsc ? `IFSC ${bank.ifsc}` : ''].filter(Boolean).join(' · ')
      : '';
    return { logo: logo ?? '', footer: '', bankText, signatory: '' };
  }

  private async buildReceiptSnapshot(
    payment: Prisma.PaymentRecordGetPayload<{}>,
    type: DocumentType,
    docNumber: string,
    issuedAt: Date,
    refundCtx: { refund: Prisma.PaymentRefundGetPayload<{}>; refundGst: Prisma.InputJsonObject } | null,
  ) {
    const pSnap = record(payment.snapshot);
    const payer = record(payment.payerDetails);
    const refRaw = string(payer.referenceRaw);
    const payDateStr = istDateStr(payment.effectiveDate);
    const dateStr = istDateStr(issuedAt);
    const gst = refundCtx ? record(refundCtx.refundGst) : record(payment.gstAdvanceSnapshot);
    const isGstVoucher = (type === DocumentType.RECEIPT_VOUCHER || type === DocumentType.REFUND_VOUCHER) && Object.keys(gst).length > 0;
    const total = refundCtx ? fixed(refundCtx.refund.amount) : fixed(payment.amount);
    const net = isGstVoucher ? string(gst.taxableValue) : total;
    const tax = isGstVoucher ? string(gst.totalTax) : '0.00';
    const comps = isGstVoucher
      ? list(gst.components).map(c => ({ kind: string(record(c).kind), rate: string(record(c).rate), amount: string(record(c).amount) }))
      : [];

    const desc = refundCtx
      ? `${string(gst.description) || 'Refund against payment'} (Refund Ref: ${refundCtx.refund.transactionRef || refundCtx.refund.id})`
      : isGstVoucher
        ? `${string(gst.description) || 'Advance toward agreed taxable services'} (Payment Ref: ${refRaw || payment.id})`
        : `Payment received via ${payment.methodKind}${refRaw ? ' · Ref ' + refRaw : ''}`;

    const items = [{ item: { key: '1', description: desc, quantity: '1', unit: 'NOS', rate: net, sacHsn: string(gst.sacCode) || '', net, tax, total, itemDiscount: '0.00', overallDiscount: '0.00', components: comps } }];
    const org = record(pSnap.organization);
    const client = record(pSnap.client);
    const addr = record(pSnap.address);
    const placeOfSupply = isGstVoucher ? [string(addr.state), string(gst.placeOfSupply)].filter(Boolean).join(' / ') : string(addr.state);
    const origDate = string(gst.originalReceiptVoucherDate).slice(0, 10);
    const statutoryStatement = type === DocumentType.REFUND_VOUCHER
      ? `Refund Voucher under Section 31(3)(e) & Rule 51. Reverse charge: ${gst.reverseCharge ? 'Yes' : 'No'}.`
      : type === DocumentType.RECEIPT_VOUCHER
        ? `Receipt Voucher under Section 31(3)(d) & Rule 50. Reverse charge: ${gst.reverseCharge ? 'Yes' : 'No'}.`
        : payment.kind === 'INVOICE_PAYMENT'
          ? 'Commercial Payment Receipt (GST accounted on Tax Invoice)'
          : 'Commercial Payment Receipt';

    return json({
      schemaVersion: 1,
      documentLabel: labels[type],
      subject: labels[type],
      number: docNumber,
      quotationDate: dateStr,
      currency: 'INR',
      organization: org,
      client,
      recipients: { address: addr },
      placeOfSupply,
      originalDocument: type === DocumentType.REFUND_VOUCHER ? string(gst.originalReceiptVoucherNumber) : (refRaw || payment.id),
      originalIssueDate: type === DocumentType.REFUND_VOUCHER ? origDate : payDateStr,
      rounding: '0.00',
      statutoryStatement,
      signatory: string(org.authorizedContact),
      items,
      totals: {
        selected: {
          gross: net,
          itemDiscount: '0.00',
          overallDiscount: '0.00',
          net,
          tax,
          grandTotal: total,
          items: [{ key: '1', net, tax, grandTotal: total, itemDiscount: '0.00', overallDiscount: '0.00', components: comps }],
        },
      },
      terms: {
        configuredTerms: {},
        finalPayment: { date: payDateStr, notes: `Payment Method: ${payment.methodKind}${refRaw ? ' · Reference: ' + refRaw : ''}` },
      },
    });
  }
}
