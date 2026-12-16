import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { AllocationEventType } from '../../../generated/prisma/enums';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { idText, object } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { istDateStr } from '../guards/financial-periods.guard';
import { PaymentAccessService } from './payment-access.service';
import { chequeHoldsAsOf } from '../repositories/payment-cheque-hold.repository';
import { pp } from '../repositories/payment-audit.repository';
import { D, fixed } from '../utils/payment-values.util';

export type StatementEntry = {
  date: string;
  entryType: string;
  reference: string;
  debit: string;
  credit: string;
  runningBalance: string;
  memoOnly?: boolean;
  notes?: string;
};

@Injectable()
export class PaymentStatementsService {
  constructor(
    private readonly txs: QuotationTransactionsService,
    private readonly access: PaymentAccessService,
  ) {}

  clientStatement(actor: Actor, rawClientId: string, input: unknown, permission: string = pp.reports, maximum?: number, transaction?: Tx) {
    const clientId = idText(rawClientId);
    const body = object(input ?? {}, ['from', 'to']);
    const fromStr = body.from ? istDateStr(String(body.from)) : '2000-01-01';
    const toStr = body.to ? istDateStr(String(body.to)) : istDateStr();
    if (fromStr > toStr) throw new ConflictException('Statement start date cannot exceed end date.');

    const read = async (tx: Tx) => {
      const client = await this.access.destinationClient(tx, actor, clientId, permission);
      await this.access.requireGlobal(tx, actor, permission);
      const invScope = await this.access.invoiceWhere(tx, actor, permission);
      const payScope = await this.access.paymentFilter(tx, actor, permission);

      const [invoices, payments, refunds, reversals, allocations] = await Promise.all([
        tx.billingInvoice.findMany({ take: maximum === undefined ? undefined : maximum + 1,
          where: { clientId, status: 'ISSUED', kind: { in: ['INVOICE', 'BILL_OF_SUPPLY', 'DEBIT_NOTE', 'CREDIT_NOTE'] }, ...invScope },
          select: { id: true, number: true, kind: true, originalId: true, issuedAt: true, financial: true },
          orderBy: { issuedAt: 'asc' },
        }),
        tx.paymentRecord.findMany({ take: maximum === undefined ? undefined : maximum + 1,
          where: { clientId, status: { in: ['CONFIRMED', 'REVERSED', 'BOUNCED'] }, isSimulated: false, confirmedAt: { not: null }, ...payScope },
          select: { id: true, kind: true, status: true, amount: true, effectiveDate: true, clearedAt: true, confirmedAt: true, methodKind: true, payerDetails: true },
          orderBy: { effectiveDate: 'asc' },
        }),
        tx.paymentRefund.findMany({ take: maximum === undefined ? undefined : maximum + 1,
          where: { clientId, status: 'DISBURSED', payment: { isSimulated: false, confirmedAt: { not: null }, ...payScope } },
          select: { id: true, paymentId: true, amount: true, effectiveDate: true, confirmedAt: true, transactionRef: true, reason: true },
          orderBy: { effectiveDate: 'asc' },
        }),
        tx.paymentReversal.findMany({ take: maximum === undefined ? undefined : maximum + 1,
          where: { payment: { clientId, isSimulated: false, confirmedAt: { not: null }, ...payScope }, status: 'CONFIRMED' },
          include: { payment: { select: { id: true, amount: true, methodKind: true } } },
          orderBy: { effectiveDate: 'asc' },
        }),
        tx.paymentAllocation.findMany({ take: maximum === undefined ? undefined : maximum + 1,
          where: { clientId, payment: { isSimulated: false, confirmedAt: { not: null }, ...payScope } },
          select: { paymentId: true, invoiceId: true, eventType: true, amount: true, effectiveDate: true },
        }),
      ]);

      if (maximum !== undefined && [invoices, payments, refunds, reversals, allocations].some(rows => rows.length > maximum))
        throw new BadRequestException('The client statement exceeds the dashboard limit.');
      const payColDate = new Map<string, string>();
      type RawEvent = { date: string; seq: number; entryType: string; reference: string; debit: ReturnType<typeof D>; credit: ReturnType<typeof D>; notes?: string };
      const allEvents: RawEvent[] = [];

      for (const inv of invoices) {
        if (!inv.issuedAt) continue;
        const d = istDateStr(inv.issuedAt);
        const amt = D(string(record(inv.financial).total) || '0');
        const isCredit = inv.kind === 'CREDIT_NOTE';
        allEvents.push({
          date: d, seq: isCredit ? 2 : 1, entryType: inv.kind, reference: inv.number ?? 'Invoice number unavailable',
          debit: isCredit ? D() : amt, credit: isCredit ? amt : D(),
        });
      }
      for (const p of payments) {
        const effStr = istDateStr(p.effectiveDate);
        const clrStr = p.clearedAt ? istDateStr(p.clearedAt) : null;
        const d = p.methodKind === 'CHEQUE' && clrStr && clrStr > effStr ? clrStr : effStr;
        payColDate.set(p.id, d);
        const ref = string(record(p.payerDetails).referenceRaw) || p.methodKind;
        allEvents.push({
          date: d, seq: 3,
          entryType: p.kind === 'ADVANCE_RECEIPT' ? 'ADVANCE_RECEIPT' : 'PAYMENT_CONFIRMED',
          reference: ref, debit: D(), credit: D(p.amount),
          notes: p.kind === 'ADVANCE_RECEIPT' ? 'Advance receipt (historical credit adjusted for allocations/refunds up to cutoff)' : undefined,
        });
      }
      const refundsByPayUpTo = (payId: string, upTo: string) => refunds
        .filter(r => r.paymentId === payId && istDateStr(r.effectiveDate ?? r.confirmedAt ?? new Date()) <= upTo)
        .reduce((s, r) => s.plus(r.amount), D());

      for (const r of refunds) {
        const d = istDateStr(r.effectiveDate ?? r.confirmedAt ?? new Date());
        allEvents.push({
          date: d, seq: 4, entryType: 'REFUND_DISBURSED',
          reference: r.transactionRef || 'Refund reference unavailable', debit: D(r.amount), credit: D(), notes: r.reason,
        });
      }
      for (const rv of reversals) {
        const d = istDateStr(rv.effectiveDate ?? rv.confirmedAt ?? new Date());
        const refundedPrior = refundsByPayUpTo(rv.paymentId, d);
        const revAmt = D(rv.payment.amount).minus(refundedPrior);
        allEvents.push({
          date: d, seq: 5, entryType: rv.kind,
          reference: 'Reversal reference unavailable', debit: revAmt.gt(0) ? revAmt : D(), credit: D(), notes: rv.reason,
        });
      }

      allEvents.sort((a, b) => a.date.localeCompare(b.date) || a.seq - b.seq);
      let running = D();
      let periodDebit = D();
      let periodCredit = D();
      let opening = D();
      const entries: StatementEntry[] = [];

      for (const ev of allEvents) {
        if (ev.date > toStr) continue;
        if (ev.date < fromStr) {
          opening = opening.plus(ev.debit).minus(ev.credit);
          running = opening;
          continue;
        }
        running = running.plus(ev.debit).minus(ev.credit);
        periodDebit = periodDebit.plus(ev.debit);
        periodCredit = periodCredit.plus(ev.credit);
        entries.push({
          date: ev.date, entryType: ev.entryType, reference: ev.reference,
          debit: fixed(ev.debit), credit: fixed(ev.credit), runningBalance: fixed(running), notes: ev.notes,
        });
      }

      const revByPayCutoff = new Set(
        reversals.filter(rv => istDateStr(rv.effectiveDate ?? rv.confirmedAt ?? new Date()) <= toStr).map(rv => rv.paymentId),
      );
      const held = await chequeHoldsAsOf(tx, payments.map(payment => payment.id), toStr, revByPayCutoff);
      let unallocatedCredit = D();
      let pendingExposure = D();
      for (const p of payments) {
        const cDate = payColDate.get(p.id) ?? '9999-12-31';
        if (cDate > toStr || revByPayCutoff.has(p.id)) continue;
        let rem = D(p.amount).minus(refundsByPayUpTo(p.id, toStr));
        if (held.has(p.id)) {
          pendingExposure = pendingExposure.plus(rem);
          continue;
        }
        for (const a of allocations) {
          if (a.paymentId !== p.id || istDateStr(a.effectiveDate) > toStr) continue;
          const isPos = a.eventType === AllocationEventType.ALLOCATE || a.eventType === AllocationEventType.ADVANCE_APPLY;
          rem = isPos ? rem.minus(a.amount) : rem.plus(a.amount);
        }
        if (rem.gt(0)) unallocatedCredit = unallocatedCredit.plus(rem);
      }

      return {
        client: { id: client.id, displayName: client.displayName },
        from: fromStr, to: toStr,
        openingBalance: fixed(opening),
        periodDebits: fixed(periodDebit),
        periodCredits: fixed(periodCredit),
        closingNetReceivable: fixed(running),
        unallocatedAdvanceCredit: fixed(unallocatedCredit),
        pendingChequeReversalExposure: fixed(pendingExposure),
        entries,
      };
    };
    return transaction ? read(transaction) : this.txs.db.$transaction(read);
  }
}
