import { ConflictException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { EmailService } from '../../../common/email/email.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { choice, idText, nullableText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { PaymentAccessService, paymentLock } from './payment-access.service';
import { PaymentAllocationsService } from './payment-allocations.service';
import { pp, paymentAudit } from '../repositories/payment-audit.repository';

@Injectable()
export class PaymentRemindersService {
  constructor(
    private readonly txs: QuotationTransactionsService,
    private readonly access: PaymentAccessService,
    private readonly allocations: PaymentAllocationsService,
    private readonly email: EmailService,
  ) {}

  list(actor: Actor, invoiceId?: string) {
    return this.txs.db.$transaction(async tx => {
      const invScope = await this.access.invoiceWhere(tx, actor, pp.view);
      return tx.paymentReminder.findMany({
        where: { invoice: invScope, ...(invoiceId ? { invoiceId: idText(invoiceId) } : {}) },
        include: { invoice: { select: { id: true, number: true } }, client: { select: { id: true, displayName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
    });
  }

  async prepare(actor: Actor, input: unknown) {
    const body = object(input, ['invoiceId', 'channel', 'recipient', 'subject', 'message']);
    const invoiceId = idText(body.invoiceId);
    const channel = choice(body.channel, ['EMAIL', 'WHATSAPP'] as const, 'reminder channel');

    const { invoice, client, outstanding, recipient, subject, message, reminder } = await this.txs.write(async tx => {
      await paymentLock(tx);
      const inv = await this.access.invoiceInScope(tx, actor, invoiceId, pp.remind);
      if (inv.status !== 'ISSUED') throw new ConflictException('Reminders apply only to issued invoices.');
      const bal = (await this.allocations.balancesMap(tx, [inv.id])).get(inv.id);
      if (!bal || bal.paymentStatus === 'PAID') {
        throw new ConflictException('Invoice is already settled in full.');
      }
      const cl = await tx.client.findUniqueOrThrow({ where: { id: inv.clientId }, select: { id: true, displayName: true, email: true, phone: true } });
      const rec = body.recipient
        ? requiredText(body.recipient, 'recipient', 190)
        : (channel === 'EMAIL' ? cl.email : cl.phone);
      if (!rec) throw new ConflictException(`Client ${channel.toLowerCase()} contact is missing.`);

      const subj = nullableText(body.subject, 'reminder subject', 180) ?? `Payment Reminder: ${inv.number} · Outstanding INR ${bal.outstanding}`;
      const msg = nullableText(body.message, 'reminder message', 1800) ?? `Dear ${cl.displayName}, please note an outstanding balance of INR ${bal.outstanding} against ${inv.number}.`;
      const row = await tx.paymentReminder.create({
        data: { invoiceId: inv.id, clientId: cl.id, actorId: actor.sub, channel, recipient: rec, subject: subj, message: msg, status: channel === 'EMAIL' ? 'SENDING' : 'PREPARED' },
      });
      await paymentAudit(tx, actor, 'PaymentReminder', row.id, 'PREPARE_REMINDER', { invoiceId: inv.id, channel, outstanding: bal.outstanding });
      return { invoice: inv, client: cl, outstanding: bal.outstanding, recipient: rec, subject: subj, message: msg, reminder: row };
    });

    if (channel === 'EMAIL') {
      try {
        await this.email.sendEmail(recipient, subject, `<p>${message.replace(/</g, '&lt;')}</p>`, undefined, { privateDelivery: true });
      } catch {
        await this.txs.db.paymentReminder.update({ where: { id: reminder.id }, data: { status: 'FAILED' } });
        throw new ServiceUnavailableException('Email transport unavailable; reminder saved as failed.');
      }
      const updated = await this.txs.db.paymentReminder.update({ where: { id: reminder.id }, data: { status: 'SENT', sentAt: new Date() } });
      return { ...updated, outstanding, clientName: client.displayName, documentNumber: invoice.number };
    }

    const digits = recipient.replace(/[^\d]/g, '');
    const whatsappUrl = `https://wa.me/${digits}?text=${encodeURIComponent(`${subject}\n${message}`)}`;
    return { ...reminder, whatsappUrl, outstanding, clientName: client.displayName, documentNumber: invoice.number };
  }
}
