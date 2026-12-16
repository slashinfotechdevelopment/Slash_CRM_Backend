import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { EmailService } from '../../../common/email/email.service';
import { commercialPermissions as p } from '../../commercial-documents/constants/document-permissions.constants';
import { list, record, safe, string } from '../../commercial-documents/utils/document-projection.util';
import { hash } from '../../commercial-documents/services/issued-documents.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { bad, choice, idText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { DocumentLinksService, publicCapabilities, type Capability } from './document-links.service';

@Injectable()
export class CommercialCommunicationService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly links: DocumentLinksService, private readonly email: EmailService) {}

  history(actor: Actor, id: string) {
    return this.txs.db.$transaction(async tx => {
      await this.links.internal(tx, actor, id, p.share);
      return tx.commercialCommunication.findMany({ where: { documentId: id }, orderBy: { createdAt: 'desc' }, take: 100 });
    });
  }

  async prepare(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['channel', 'recipient', 'subject', 'message', 'attachPdf', 'retryOfId', 'capabilities']);
    const channel = choice(body.channel, ['EMAIL', 'WHATSAPP'], 'communication channel');
    const recipientType = choice(body.recipient, ['client', 'contact'], 'document recipient');
    const subject = requiredText(body.subject, 'subject', 180, /^[^\r\n]+$/);
    const bodyText = requiredText(body.message, 'message', 4000);
    if (body.attachPdf !== undefined && typeof body.attachPdf !== 'boolean') bad('attach PDF');
    if (channel === 'WHATSAPP' && (body.attachPdf || body.retryOfId)) bad('WhatsApp operation');
    const plan = await this.txs.write(async tx => {
      const doc = await this.links.internal(tx, actor, id, p.share, true);
      await this.links.internal(tx, actor, id, p.links);
      this.links.eligible(doc);
      const snapshot = record(record(doc.snapshot).content);
      const recipientData = record(recipientType === 'client' ? snapshot.client : record(snapshot.recipients).contact);
      const phone = string(recipientData.phone).replace(/[^0-9]/g, '');
      const recipient = channel === 'EMAIL' ? string(recipientData.email) : phone.length === 10 ? '91' + phone : phone;
      if (channel === 'EMAIL' ? !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(recipient) : !/^\d{8,15}$/.test(recipient))
        bad('recipient on the issued document');
      const retry = body.retryOfId === undefined ? null : await tx.commercialCommunication.findFirst({
        where: { id: idText(body.retryOfId), documentId: id, state: 'FAILED', channel, recipient } });
      if (body.retryOfId !== undefined && !retry) throw new ConflictException('Select a failed attempt for this recipient.');
      if (retry && await tx.commercialCommunication.findFirst({ where: { retryOfId: retry.id } }))
        throw new ConflictException('This delivery attempt already has a retry.');
      const caps: Capability[] = body.capabilities === undefined ? ['view', 'download'] :
        list(body.capabilities).map(value => choice(value, publicCapabilities, 'link capability'));
      if (caps.includes('download') || body.attachPdf) await this.links.internal(tx, actor, id, p.download);
      const link = await this.links.createIn(tx, actor, doc, caps);
      let pdf: Buffer | undefined;
      if (body.attachPdf) {
        const bytes = await tx.commercialDocument.findUniqueOrThrow({ where: { id }, select: { pdfBytes: true } });
        if (!bytes.pdfBytes || hash(Buffer.from(bytes.pdfBytes)) !== doc.sha256)
          throw new NotFoundException('Verified PDF attachment is unavailable.');
        pdf = Buffer.from(bytes.pdfBytes);
      }
      const attempt = await tx.commercialCommunication.create({ data: { documentId: doc.id, linkId: link.id, actorId: actor.sub,
        channel, recipient, subject, state: channel === 'EMAIL' ? 'SENDING' : 'SHARE_PREPARED',
        completedAt: channel === 'WHATSAPP' ? new Date() : null, retryOfId: retry?.id } });
      await tx.auditLog.create({ data: { module: 'commercial_documents', actorUserId: actor.sub, entityType: 'CommercialCommunication',
        entityId: attempt.id, action: 'CREATE', newValues: { channel, state: attempt.state } } });
      return { attempt, message: bodyText + '\n\n' + link.url, url: link.url, pdf,
        filename: [string(snapshot.number), string(snapshot.revisionLabel)].join('-').replace(/[^A-Za-z0-9_.-]/g, '-') + '.pdf' };
    });
    if (channel === 'WHATSAPP') return { id: plan.attempt.id, state: plan.attempt.state, link: plan.url,
      message: plan.message, whatsapp: 'https://wa.me/' + plan.attempt.recipient + '?text=' + encodeURIComponent(plan.message) };
    let state = 'SMTP_ACCEPTED';
    try {
      await this.email.sendEmail(plan.attempt.recipient!, subject, '<p>' + safe(bodyText).replace(/\n/g, '<br>') +
        '</p><p><a href="' + safe(plan.url) + '">Open the document</a></p>', plan.message,
        { privateDelivery: true, attachments: plan.pdf ? [{ filename: plan.filename, content: plan.pdf, contentType: 'application/pdf' }] : [] });
    } catch { state = 'FAILED'; }
    return this.txs.write(async tx => {
      const updated = await tx.commercialCommunication.update({ where: { id: plan.attempt.id, state: 'SENDING' },
        data: { state, completedAt: new Date() } });
      if (state === 'FAILED' && updated.linkId) await tx.commercialLink.updateMany({ where: { id: updated.linkId, revokedAt: null },
        data: { revokedAt: new Date() } });
      if (state === 'SMTP_ACCEPTED' && updated.linkId) {
        const doc = await tx.commercialDocument.findUniqueOrThrow({ where: { id }, select: { proposalRevisionId: true, changeOrderRevisionId: true } });
        if (doc.proposalRevisionId) await tx.proposalRevision.updateMany({ where: { id: doc.proposalRevisionId, status: 'ISSUED' },
          data: { status: 'SENT', version: { increment: 1 } } });
        if (doc.changeOrderRevisionId) await tx.changeOrderRevision.updateMany({ where: { id: doc.changeOrderRevisionId, status: 'ISSUED' },
          data: { status: 'SENT', version: { increment: 1 } } });
      }
      await tx.auditLog.create({ data: { module: 'commercial_documents', actorUserId: actor.sub, entityType: 'CommercialCommunication',
        entityId: updated.id, action: 'STATUS_CHANGE', newValues: { state } } });
      return { id: updated.id, state };
    });
  }
}
