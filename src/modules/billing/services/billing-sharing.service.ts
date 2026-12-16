import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { EmailService } from '../../../common/email/email.service';
import { safe } from '../../commercial-documents/utils/document-projection.util';
import { hash } from '../../commercial-documents/services/issued-documents.service';
import { publicOrigin } from '../../commercial-engagement/services/document-links.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { bad, choice, idText, integer, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { BillingAccessService, billingAudit, billingLock, p } from './billing-access.service';
import { BillingDocumentsService, forCustomer, labels } from './billing-documents.service';

const hidden = () => new NotFoundException('This billing link is unavailable.');
const metadata = { id: true, channel: true, status: true, createdAt: true, expiresAt: true,
  revokedAt: true, completedAt: true } as const;

@Injectable()
export class BillingSharingService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: BillingAccessService,
    private readonly documents: BillingDocumentsService, private readonly email: EmailService) {}

  async create(actor: Actor, rawId: string, input: unknown) {
    const body = object(input, ['channel', 'days']);
    const id = idText(rawId), channel = choice(body.channel, ['LINK', 'EMAIL', 'WHATSAPP'], 'sharing method');
    const days = body.days === undefined ? 7 : integer(body.days, 'link lifetime in days', 1, 30);
    const origin = publicOrigin();
    const token = randomBytes(32).toString('base64url');
    const url = origin + '/public/billing#' + token;
    const plan = await this.txs.write(async tx => {
      await billingLock(tx);
      const invoice = await this.access.invoice(tx, actor, id, p.share);
      await this.access.invoice(tx, actor, id, p.download);
      if (invoice.status !== 'ISSUED') throw new ConflictException('Only an issued invoice can be shared.');
      await this.documents.verifiedFile(tx, invoice);
      const client = await tx.client.findUniqueOrThrow({ where: { id: invoice.clientId }, select: { phone: true, email: true } });
      const digits = client.phone?.replace(/\D/g, '') ?? '';
      const recipient = channel === 'EMAIL' ? client.email : channel === 'WHATSAPP' ? (digits.length === 10 ? '91' + digits : digits) : null;
      if (channel === 'EMAIL' && (!recipient || !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(recipient))) bad('Client email');
      if (channel === 'WHATSAPP' && (!recipient || !/^\d{8,15}$/.test(recipient))) bad('Client phone');
      const now = new Date(), expiresAt = new Date(now.getTime() + days * 86400000);
      const share = await tx.billingShare.create({ data: { invoiceId: id, actorId: actor.sub, tokenHash: hash(token), channel, recipient,
        status: channel === 'EMAIL' ? 'SENDING' : 'SHARE_PREPARED', expiresAt, completedAt: channel === 'EMAIL' ? null : now },
        select: metadata });
      await billingAudit(tx, actor, 'BillingShare', share.id, 'PREPARE', { invoiceId: id, channel, status: share.status });
      return { share, recipient, subject: labels[invoice.kind] + ' ' + invoice.number };
    });
    if (channel !== 'EMAIL') return { ...plan.share, url,
      whatsapp: channel === 'WHATSAPP' ? 'https://wa.me/' + plan.recipient + '?text=' + encodeURIComponent(plan.subject + '\n' + url) : null };
    let status = 'SMTP_ACCEPTED';
    try {
      await this.email.sendEmail(plan.recipient!, plan.subject, '<p><a href="' + safe(url) + '">Open the billing document</a></p>',
        plan.subject + '\n' + url, { privateDelivery: true });
    } catch { status = 'FAILED'; }
    return this.txs.write(async tx => {
      const share = await tx.billingShare.update({ where: { id: plan.share.id, status: 'SENDING' }, data: {
        status, completedAt: new Date(), ...(status === 'FAILED' ? { revokedAt: new Date() } : {}),
      }, select: metadata });
      await billingAudit(tx, actor, 'BillingShare', share.id, status, { invoiceId: id });
      return share;
    });
  }

  history(actor: Actor, rawId: string) {
    const id = idText(rawId);
    return this.txs.db.$transaction(async tx => {
      await this.access.invoice(tx, actor, id, p.share);
      return tx.billingShare.findMany({ where: { invoiceId: id }, orderBy: { createdAt: 'desc' }, take: 100, select: metadata });
    });
  }

  revoke(actor: Actor, rawId: string, shareId: string) {
    const id = idText(rawId);
    return this.txs.write(async tx => {
      await billingLock(tx);
      await this.access.invoice(tx, actor, id, p.share);
      const result = await tx.billingShare.updateMany({ where: { invoiceId: id, id: idText(shareId), revokedAt: null },
        data: { revokedAt: new Date() } });
      if (!result.count) throw hidden();
      await billingAudit(tx, actor, 'BillingShare', shareId, 'REVOKE', { invoiceId: id });
      return { revoked: true };
    });
  }

  publicFile(raw: unknown) {
    const secret = requiredText(raw, 'billing document token', 43, /^[A-Za-z0-9_-]{43}$/);
    return this.txs.db.$transaction(async tx => {
      const share = await tx.billingShare.findUnique({ where: { tokenHash: hash(secret) }, include: { invoice: true } });
      if (!share || share.revokedAt || share.expiresAt <= new Date() || share.invoice.status !== 'ISSUED' ||
        !['SHARE_PREPARED', 'SMTP_ACCEPTED'].includes(share.status))
        throw hidden();
      forCustomer(share.invoice);
      return this.documents.verifiedFile(tx, share.invoice);
    });
  }
}
