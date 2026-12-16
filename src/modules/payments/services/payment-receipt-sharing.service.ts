import { ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { EmailService } from '../../../common/email/email.service';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { publicOrigin } from '../../commercial-engagement/services/document-links.service';
import { hash } from '../../commercial-documents/services/issued-documents.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { bad, dateOnly, idText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { paymentAudit, pp } from '../repositories/payment-audit.repository';
import { PaymentReceiptsService } from './payment-receipts.service';

const unavailable = () => new NotFoundException('This receipt link is unavailable.');

@Injectable()
export class PaymentReceiptSharingService {
  constructor(
    private readonly txs: QuotationTransactionsService,
    private readonly receipts: PaymentReceiptsService,
    private readonly email: EmailService,
  ) {}

  createShare(actor: Actor, rawReceiptId: string, input: unknown, channel = 'LINK', recipient?: string | null) {
    const id = idText(rawReceiptId);
    const body = object(input ?? {}, ['expiresAt']);
    const defaultExpiry = new Date(Date.now() + 30 * 86400_000);
    const expiresAt = body.expiresAt ? new Date(dateOnly(String(body.expiresAt).slice(0, 10), 'share expiry') + 'T23:59:59.999+05:30') : defaultExpiry;
    if (!Number.isFinite(expiresAt.getTime()) || expiresAt <= new Date()) bad('valid expiration date');

    return this.txs.write(async tx => {
      await this.receipts.accessReceipt(tx, actor, id, pp.view);
      const pdf = await tx.receiptPdf.findUnique({ where: { receiptId: id }, select: { state: true } });
      if (pdf?.state !== 'READY') throw new ConflictException('Render and verify the receipt PDF before sharing.');

      const rawToken = randomBytes(32).toString('base64url');
      const share = await tx.receiptShare.create({
        data: {
          receiptId: id,
          actorId: actor.sub,
          tokenHash: hash(rawToken),
          channel,
          recipient: recipient ?? null,
          status: channel === 'LINK' ? 'ACTIVE' : 'PREPARED',
          expiresAt,
        },
      });
      await paymentAudit(tx, actor, 'ReceiptShare', share.id, 'CREATE_SHARE', { receiptId: id, channel, expiresAt: expiresAt.toISOString() });
      const url = `${publicOrigin()}/public/billing/receipt/${rawToken}`;
      return { id: share.id, token: rawToken, url, expiresAt };
    });
  }

  revokeShare(actor: Actor, rawShareId: string) {
    const shareId = idText(rawShareId);
    return this.txs.write(async tx => {
      const share = await tx.receiptShare.findUnique({ where: { id: shareId } });
      if (!share) throw new NotFoundException('Receipt share link not found.');
      await this.receipts.accessReceipt(tx, actor, share.receiptId, pp.view);
      if (share.revokedAt) return share;
      const updated = await tx.receiptShare.update({ where: { id: shareId }, data: { status: 'REVOKED', revokedAt: new Date() } });
      await paymentAudit(tx, actor, 'ReceiptShare', shareId, 'REVOKE_SHARE', { receiptId: share.receiptId });
      return updated;
    });
  }

  async sendEmail(actor: Actor, rawReceiptId: string, input: unknown) {
    const body = object(input ?? {}, ['email', 'recipientEmail', 'expiresAt']);
    const receiptRow = await this.txs.db.paymentReceipt.findUniqueOrThrow({
      where: { id: idText(rawReceiptId) },
      include: { client: { select: { email: true } } },
    });
    const rawEmail = body.email ?? body.recipientEmail ?? receiptRow.client.email;
    const recipientEmail = requiredText(rawEmail, 'recipient email', 254, /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
    const share = await this.createShare(actor, rawReceiptId, { expiresAt: body.expiresAt }, 'EMAIL', recipientEmail);
    const receipt = receiptRow;
    const total = string(record(record(record(receipt.snapshot).totals).selected).grandTotal);
    try {
      await this.email.sendEmail(
        recipientEmail,
        `Slash CRM · ${receipt.number} (${receipt.kind.replace(/_/g, ' ')})`,
        `<p>Dear Client,</p><p>Please view and download your verified ${receipt.kind.replace(/_/g, ' ')} <strong>${receipt.number}</strong>${total ? ` (INR ${total})` : ''}:</p><p><a href="${share.url}">${share.url}</a></p>`,
        undefined,
        { privateDelivery: true },
      );
    } catch {
      throw new ServiceUnavailableException('Email delivery is currently unavailable; use the direct share URL.');
    }
    await this.txs.write(async tx => {
      await tx.receiptShare.update({ where: { id: share.id }, data: { status: 'SENT', completedAt: new Date() } });
      await paymentAudit(tx, actor, 'PaymentReceipt', receipt.id, 'SEND_EMAIL', { recipientEmail, shareId: share.id });
    });
    return { ...share, recipientEmail };
  }

  async prepareWhatsApp(actor: Actor, rawReceiptId: string, input: unknown) {
    const body = object(input ?? {}, ['phone', 'expiresAt']);
    const digits = String(body.phone ?? '').replace(/[^\d]/g, '');
    const share = await this.createShare(actor, rawReceiptId, { expiresAt: body.expiresAt }, 'WHATSAPP', digits || null);
    const receipt = await this.txs.db.paymentReceipt.findUniqueOrThrow({ where: { id: idText(rawReceiptId) } });
    const total = string(record(record(record(receipt.snapshot).totals).selected).grandTotal);
    const text = encodeURIComponent(`Your Slash Infotech ${receipt.kind.replace(/_/g, ' ')} ${receipt.number}${total ? ` (INR ${total})` : ''} is available here: ${share.url}`);
    const whatsappUrl = digits ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/?text=${text}`;
    await this.txs.write(tx => paymentAudit(tx, actor, 'PaymentReceipt', receipt.id, 'PREPARE_WHATSAPP', { shareId: share.id }));
    return { ...share, whatsappUrl };
  }

  publicView(rawToken: unknown) {
    const token = requiredText(rawToken, 'receipt link token', 43, /^[A-Za-z0-9_-]{43}$/);
    return this.txs.db.$transaction(async tx => {
      const share = await tx.receiptShare.findUnique({
        where: { tokenHash: hash(token) },
        include: { receipt: { include: { pdf: { select: { state: true, sha256: true } } } } },
      });
      if (!share || share.revokedAt || share.expiresAt <= new Date() || share.receipt.pdf?.state !== 'READY') {
        throw unavailable();
      }
      const { receipt } = share;
      const total = string(record(record(record(receipt.snapshot).totals).selected).grandTotal);
      return {
        id: receipt.id,
        kind: receipt.kind,
        number: receipt.number,
        issuedAt: receipt.issuedAt,
        total,
        snapshot: receipt.snapshot,
        expiresAt: share.expiresAt,
      };
    });
  }

  publicDownload(rawToken: unknown) {
    const token = requiredText(rawToken, 'receipt link token', 43, /^[A-Za-z0-9_-]{43}$/);
    return this.txs.db.$transaction(async tx => {
      const share = await tx.receiptShare.findUnique({ where: { tokenHash: hash(token) }, include: { receipt: true } });
      if (!share || share.revokedAt || share.expiresAt <= new Date()) throw unavailable();
      return this.receipts.verifiedFile(tx, share.receipt.id, share.receipt.number);
    });
  }
}
