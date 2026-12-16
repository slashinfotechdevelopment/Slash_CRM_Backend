import { Injectable } from '@nestjs/common';
import { chequeHoldsAsOf } from '../../payments/repositories/payment-cheque-hold.repository';
import { paymentCollectionDateStr } from '../../payments/utils/payment-report-attribution.util';
import { settlementPeriod } from '../../payments/repositories/payment-report-period.repository';
import { PaymentStatementsService } from '../../payments/services/payment-statements.service';
import { PaymentReportsService } from '../../payments/services/payment-reports.service';
import { D } from '../../payments/utils/payment-values.util';
import type { Report, Row } from '../types/insight-contract.types';
import { date, status, type ReportContext } from '../utils/insight-query.util';
import { PaymentStatus } from '../../../generated/prisma/enums';
import { payments } from './finance-metrics.repository';
import { paymentProjectAgreement } from './payment-project-scope.repository';
import { paymentRows } from './finance-report-rows.repository';

const permission = (c: ReportContext) => c.exporting ? 'payments.export' : 'payments.reports';
const page = (rows: Row[], c: ReportContext, summary?: Report['summary']): Report =>
  ({ rows: rows.slice(c.skip, c.skip + c.size), total: rows.length, summary });
const asOf = (c: ReportContext) => c.period.today.toISOString().slice(0, 10);

@Injectable()
export class FinanceReportsRepository {
  constructor(private readonly reports: PaymentReportsService, private readonly statements: PaymentStatementsService) {}

  read(key: string, c: ReportContext): Promise<Report> {
    if (key === 'payment-pending') return paymentRows({ ...c, measure: 'pending', activity: false });
    if (key === 'payment-cheques') return this.cheques(c);
    if (key === 'payment-advances') return this.advances(c);
    if (key === 'payment-statements') return this.statement(c);
    if (key === 'payment-adjustments') return this.adjustments(c);
    return this.aging(c, key === 'payment-overdue');
  }

  private async aging(c: ReportContext, overdue: boolean) {
    const report = await this.reports.outstandingAndAging(c.actor, { clientId: c.filters.client, asOfDate: asOf(c) },
      permission(c), 5000, c.tx);
    const items = report.items.filter(row => (!overdue || row.daysPastDue > 0) &&
      (!c.filters.agingBucket || row.bucket === c.filters.agingBucket));
    return page(items.map(row => ({ Document: row.number, Client: row.clientName, Due: row.dueOn, Bucket: row.bucket,
      'Days past due': row.daysPastDue, 'Net billable': row.netBillable, Paid: row.paidAsOf, Outstanding: row.outstandingAsOf,
    })), c, [{ label: overdue ? 'Overdue balance' : 'Outstanding', unit: 'INR',
      value: items.reduce((sum, row) => sum.plus(row.outstandingAsOf), D()).toFixed(2) }]);
  }

  private async cheques(c: ReportContext): Promise<Report> {
    const today = asOf(c);
    const where = { AND: [await payments(c, c.exporting), { methodKind: 'CHEQUE', status: status(c.filters.status, PaymentStatus) },
      c.filters.project ? { agreement: await paymentProjectAgreement(c, { id: c.filters.project }) } : {},
    ] };
    const [rows, total] = await Promise.all([
      c.tx.paymentRecord.findMany({ where, orderBy: [{ effectiveDate: 'desc' }, { id: 'desc' }],
        skip: c.skip, take: c.size, select: { id: true, amount: true, methodKind: true, currency: true, status: true,
          effectiveDate: true, clearedAt: true, client: { select: { displayName: true } },
          reversals: { where: { status: 'CONFIRMED', ...settlementPeriod(undefined, today) }, select: { id: true } },
        } }),
      c.tx.paymentRecord.count({ where }),
    ]);
    const posted = new Set(rows.filter(row => row.reversals.length).map(row => row.id));
    const held = await chequeHoldsAsOf(c.tx, rows.map(row => row.id), today, posted);
    return { total, rows: rows.map(row => ({ Client: row.client.displayName, Status: row.status, Currency: row.currency,
      Amount: row.amount.toFixed(2), Effective: paymentCollectionDateStr(row), 'Reversal hold': held.has(row.id) ? 'Yes' : 'No',
    })) };
  }

  private async adjustments(c: ReportContext): Promise<Report> {
    const payment = await payments(c, c.exporting);
    const dates = settlementPeriod(c.period.labels.from, c.period.labels.to);
    const [refunds, reversals] = await Promise.all([
      c.tx.paymentRefund.findMany({ where: { payment, ...dates, status: 'DISBURSED' },
        select: { id: true, status: true, amount: true, effectiveDate: true, confirmedAt: true,
          payment: { select: { currency: true, client: { select: { displayName: true } } } } } }),
      c.tx.paymentReversal.findMany({ where: { payment: { AND: [payment, { confirmedAt: { not: null } }] },
        ...dates, status: 'CONFIRMED' }, select: { id: true, status: true, kind: true, effectiveDate: true, confirmedAt: true,
          payment: { select: { amount: true, refundedAmount: true, currency: true, client: { select: { displayName: true } } } } } }),
    ]);
    const rows = [
      ...refunds.map(row => ({ ...row, kind: 'REFUND', amount: row.amount })),
      ...reversals.map(row => ({ ...row, amount: row.payment.amount.minus(row.payment.refundedAmount) })),
    ];
    const sums = new Map<string, { label: string; unit: string; value: ReturnType<typeof D> }>();
    for (const row of rows) {
      const label = row.kind === 'REFUND' ? 'Refunds disbursed' : 'Reversed or bounced';
      const unit = row.payment.currency;
      const key = unit + label;
      const item = sums.get(key) ?? { label, unit, value: D() };
      item.value = item.value.plus(row.amount);
      sums.set(key, item);
    }
    rows.sort((a, b) => Number(b.effectiveDate ?? b.confirmedAt) - Number(a.effectiveDate ?? a.confirmedAt) || a.id.localeCompare(b.id));
    return page(rows.map(row => ({ Type: row.kind, Client: row.payment.client.displayName, Status: row.status,
      Date: date(row.effectiveDate ?? row.confirmedAt), Currency: row.payment.currency, Amount: row.amount.toFixed(2) })), c,
    [...sums.values()].map(row => ({ ...row, value: row.value.toFixed(2) })));
  }

  private async advances(c: ReportContext) {
    const rows: Row[] = [];
    let total = 0;
    const { from, to } = c.period.labels;
    const report = await this.reports.collections(c.actor, { clientId: c.filters.client, projectId: c.filters.project,
      methodKind: c.filters.method, from, to, groupBy: 'CLIENT' }, permission(c), undefined, c.tx, row => {
      if (total >= c.skip && rows.length < c.size)
        rows.push({ Payment: row.paymentId, Client: row.client, Kind: row.kind, Currency: row.currency, Unapplied: row.amount });
      total++;
    });
    return { total, rows, summary: [{ label: 'Unallocated advance credit', unit: 'INR', value: report.summary.unallocatedAdvanceCredit }] };
  }

  private async statement(c: ReportContext) {
    const { from, to } = c.period.labels;
    if (!c.filters.client) return this.aging(c, false);
    const report = await this.statements.clientStatement(c.actor, c.filters.client, { from, to }, permission(c), 5000, c.tx);
    return page(report.entries.map(row => ({ Date: row.date, Type: row.entryType, Debit: row.debit, Credit: row.credit,
      Balance: row.runningBalance })), c, [
      ['Opening balance', report.openingBalance], ['Period debits', report.periodDebits], ['Period credits', report.periodCredits],
      ['Closing net receivable', report.closingNetReceivable], ['Unallocated credit', report.unallocatedAdvanceCredit],
    ].map(([label, value]) => ({ label, value, unit: 'INR' })));
  }
}
