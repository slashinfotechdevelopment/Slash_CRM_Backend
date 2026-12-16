import { BadRequestException, Injectable } from '@nestjs/common';
import { AllocationEventType } from '../../../generated/prisma/enums';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { choice, idText, object } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { istDateStr, istDateValue } from '../guards/financial-periods.guard';
import { PaymentAccessService } from './payment-access.service';
import { pp } from '../repositories/payment-audit.repository';
import { parsePolicyConfig } from './payment-policy.service';
import type { ReportFilters } from '../utils/payment-report-attribution.util';
import type { collectionStatuses } from '../repositories/payment-report-period.repository';
import { readPaymentCollections } from '../repositories/payment-collection-read.repository';
import { D, fixed } from '../utils/payment-values.util';

const isPos = (t: AllocationEventType) => t === 'ALLOCATE' || t === 'ADVANCE_APPLY';
export type UnappliedCollection = { paymentId: string; client: string; kind: string; currency: string; amount: string };

export const reportGroupings = [
  'DAILY', 'MONTHLY', 'YEARLY', 'METHOD', 'BANK_ACCOUNT', 'CLIENT',
  'DEAL', 'AGREEMENT', 'PROJECT', 'COURSE', 'INTERNSHIP', 'GST_ADVANCES', 'REFUNDS',
] as const;

@Injectable()
export class PaymentReportsService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: PaymentAccessService) {}

  outstandingAndAging(actor: Actor, input: unknown, permission: string = pp.reports, maximum?: number, transaction?: Tx) {
    const body = object(input ?? {}, ['asOfDate', 'clientId']);
    const asOfStr = body.asOfDate ? istDateStr(String(body.asOfDate)) : istDateStr();
    const asOfEnd = new Date(asOfStr + 'T23:59:59.999+05:30');
    const asOfDateVal = istDateValue(asOfStr);
    const clientId = body.clientId ? idText(body.clientId) : undefined;

    const read = async (tx: Tx) => {
      const invScope = await this.access.invoiceWhere(tx, actor, permission);
      const payScope = await this.access.paymentFilter(tx, actor, permission);
      const pol = parsePolicyConfig((await tx.paymentPolicy.findUniqueOrThrow({ where: { id: 1 } })).configuration);
      const [b1, b2, b3] = [pol.agingBuckets[0] ?? 30, pol.agingBuckets[1] ?? 60, pol.agingBuckets[2] ?? 90];

      const [invoices, credits, allocs] = await Promise.all([
        tx.billingInvoice.findMany({ take: maximum === undefined ? undefined : maximum + 1,
          where: { AND: [invScope, { ...(clientId ? { clientId } : {}), status: 'ISSUED', kind: { in: ['INVOICE', 'BILL_OF_SUPPLY', 'DEBIT_NOTE'] }, issuedAt: { lte: asOfEnd } }] },
          include: { client: { select: { id: true, displayName: true } } },
          orderBy: [{ issuedAt: 'asc' }],
        }),
        tx.billingInvoice.findMany({ take: maximum === undefined ? undefined : maximum + 1,
          where: { AND: [invScope, { ...(clientId ? { clientId } : {}), kind: 'CREDIT_NOTE', status: 'ISSUED', issuedAt: { lte: asOfEnd } }] },
          select: { originalId: true, financial: true },
        }),
        tx.paymentAllocation.findMany({ take: maximum === undefined ? undefined : maximum + 1,
          where: { ...(clientId ? { clientId } : {}), effectiveDate: { lte: asOfDateVal }, payment: { isSimulated: false, confirmedAt: { not: null }, ...payScope } },
          select: { invoiceId: true, eventType: true, amount: true },
        }),
      ]);

      if (maximum !== undefined && [invoices, credits, allocs].some(rows => rows.length > maximum)) throw new BadRequestException('Narrow the outstanding report filters.');
      const creditMap = new Map<string, ReturnType<typeof D>>();
      for (const c of credits) if (c.originalId) creditMap.set(c.originalId, (creditMap.get(c.originalId) ?? D()).plus(D(string(record(c.financial).total) || '0')));
      const paidMap = new Map<string, ReturnType<typeof D>>();
      for (const a of allocs) {
        const cur = paidMap.get(a.invoiceId) ?? D();
        paidMap.set(a.invoiceId, isPos(a.eventType) ? cur.plus(a.amount) : cur.minus(a.amount));
      }

      const bucketTotals = { current: D(), bucket1: D(), bucket2: D(), bucket3: D(), over: D() };
      const rows = invoices.map(inv => {
        const total = D(string(record(inv.financial).total) || '0');
        const netBillable = total.minus(creditMap.get(inv.id) ?? D()).gt(0) ? total.minus(creditMap.get(inv.id) ?? D()) : D();
        const paid = (paidMap.get(inv.id) ?? D()).gt(0) ? (paidMap.get(inv.id) ?? D()) : D();
        const outstanding = netBillable.minus(paid).gt(0) ? netBillable.minus(paid) : D();
        const dueStr = string(record(inv.financial).dueOn) || (inv.issuedAt ? istDateStr(inv.issuedAt) : asOfStr);
        const daysPastDue = Math.floor((Date.parse(asOfStr + 'T00:00:00Z') - Date.parse(dueStr + 'T00:00:00Z')) / 86400_000);
        const bucket = outstanding.eq(0) ? 'SETTLED' : daysPastDue <= 0 ? 'CURRENT' : daysPastDue <= b1 ? `1-${b1}` : daysPastDue <= b2 ? `${b1 + 1}-${b2}` : daysPastDue <= b3 ? `${b2 + 1}-${b3}` : `${b3}+`;
        if (outstanding.gt(0)) {
          if (bucket === 'CURRENT') bucketTotals.current = bucketTotals.current.plus(outstanding);
          else if (bucket.startsWith('1-')) bucketTotals.bucket1 = bucketTotals.bucket1.plus(outstanding);
          else if (bucket.startsWith(`${b1 + 1}-`)) bucketTotals.bucket2 = bucketTotals.bucket2.plus(outstanding);
          else if (bucket.startsWith(`${b2 + 1}-`)) bucketTotals.bucket3 = bucketTotals.bucket3.plus(outstanding);
          else bucketTotals.over = bucketTotals.over.plus(outstanding);
        }
        return {
          invoiceId: inv.id, number: inv.number, kind: inv.kind, clientId: inv.clientId, clientName: inv.client.displayName,
          issuedOn: inv.issuedAt ? istDateStr(inv.issuedAt) : '', dueOn: dueStr, daysPastDue: Math.max(0, daysPastDue),
          bucket, netBillable: fixed(netBillable), paidAsOf: fixed(paid), outstandingAsOf: fixed(outstanding),
        };
      }).filter(r => D(r.outstandingAsOf).gt(0));

      const totalOutstanding = Object.values(bucketTotals).reduce((s, d) => s.plus(d), D());
      return {
        asOfDate: asOfStr,
        agingThresholds: [b1, b2, b3],
        totals: {
          outstanding: fixed(totalOutstanding),
          current: fixed(bucketTotals.current),
          [`days_1_${b1}`]: fixed(bucketTotals.bucket1),
          [`days_${b1 + 1}_${b2}`]: fixed(bucketTotals.bucket2),
          [`days_${b2 + 1}_${b3}`]: fixed(bucketTotals.bucket3),
          [`days_${b3}_plus`]: fixed(bucketTotals.over),
        },
        items: rows,
      };
    };
    return transaction ? read(transaction) : this.txs.db.$transaction(read);
  }

  collections(actor: Actor, input: unknown, permission: string = pp.reports, maximum?: number, transaction?: Tx,
    onUnapplied?: (row: UnappliedCollection) => void, selectedStatus?: typeof collectionStatuses[number]) {
    const body = object(input ?? {}, ['groupBy', 'from', 'to', 'clientId', 'dealId', 'agreementId', 'projectId', 'courseId', 'internshipId', 'methodKind', 'bankAccountId']);
    const groupBy = choice(body.groupBy ?? 'MONTHLY', reportGroupings, 'report grouping');
    const fromStr = body.from ? istDateStr(String(body.from)) : undefined;
    const toStr = body.to ? istDateStr(String(body.to)) : undefined;
    const filters: ReportFilters = {
      clientId: body.clientId ? idText(body.clientId) : undefined,
      dealId: body.dealId ? idText(body.dealId) : undefined,
      agreementId: body.agreementId ? idText(body.agreementId) : undefined,
      projectId: body.projectId ? idText(body.projectId) : undefined,
      courseId: body.courseId ? idText(body.courseId) : undefined,
      internshipId: body.internshipId ? idText(body.internshipId) : undefined,
      methodKind: body.methodKind ? String(body.methodKind).trim().toUpperCase().slice(0, 24) : undefined,
      bankAccountId: body.bankAccountId ? idText(body.bankAccountId) : undefined,
    };
    const read = (tx: Tx) => readPaymentCollections({ tx, access: this.access, actor, permission,
      filters, from: fromStr, to: toStr, groupBy, maximum, selectedStatus, onUnapplied });
    return transaction ? read(transaction) : this.txs.db.$transaction(read);
  }
}
