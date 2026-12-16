import type { Prisma } from '../../../generated/prisma/client';
import { buildPaymentSlices, paymentCollectionDateStr } from '../../payments/utils/payment-report-attribution.util';
import { collectionPeriod, collectionStatuses } from '../../payments/repositories/payment-report-period.repository';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { D } from '../../quotations/utils/quotation-calculation.util';
import { date, iso, type ReportContext } from '../utils/insight-query.util';
import type { Report } from '../types/insight-contract.types';
import { invoices, payments } from './finance-metrics.repository';
import { serviceBillingReport } from './billing-service-projection.repository';
import { paymentProjectAgreement } from './payment-project-scope.repository';

export const billingRows = async (c: ReportContext): Promise<Report> => {
  const issued = c.filters.status ? c.filters.status === 'ISSUED' : c.measure !== 'states';
  const dates = c.activity !== false;
  const where: Prisma.BillingInvoiceWhereInput = { AND: [await invoices(c, c.exporting), {
    status: !c.filters.status && issued ? 'ISSUED' : undefined,
    issuedAt: dates && issued ? c.period.timestamps : undefined,
    createdAt: dates && !issued ? c.period.timestamps : undefined,
    kind: c.measure === 'adjustments' ? { in: ['DEBIT_NOTE', 'CREDIT_NOTE'] } :
      issued ? { in: ['INVOICE', 'BILL_OF_SUPPLY', 'DEBIT_NOTE', 'CREDIT_NOTE'] } : undefined,
  }] };
  if (c.measure === 'services' || c.filters.offering || c.filters.serviceCategory) return serviceBillingReport(c, where);
  const orderBy = [{ [issued ? 'issuedAt' : 'createdAt']: 'desc' as const }, { id: 'desc' as const }];
  const [rows, total, summary] = await Promise.all([
    c.tx.billingInvoice.findMany({ where, take: c.size, skip: c.skip, orderBy, select: {
      number: true, kind: true, status: true, issuedAt: true, financial: true, client: { select: { displayName: true } },
    } }),
    c.tx.billingInvoice.count({ where }),
    issued ? issuedTotals(c, where) : undefined,
  ]);
  return { total, summary, rows: rows.map(row => ({
    Document: row.number, Kind: row.kind, Status: row.status, Issued: iso(row.issuedAt), Client: row.client.displayName,
    'INR total': string(record(row.financial).total), 'INR GST': string(record(row.financial).tax),
  })) };
};

async function issuedTotals(c: ReportContext, where: Prisma.BillingInvoiceWhereInput) {
  let after: string | undefined;
  const totals = { gross: D(), credits: D(), debits: D(), gst: D() };
  const size = 500;
  for (;;) {
    const rows = await c.tx.billingInvoice.findMany({ where: { AND: [where, { id: { gt: after } }] },
      take: size, orderBy: { id: 'asc' }, select: { id: true, kind: true, financial: true } });
    for (const row of rows) {
      const financial = record(row.financial);
      const column = row.kind === 'CREDIT_NOTE' ? 'credits' : row.kind === 'DEBIT_NOTE' ? 'debits' : 'gross';
      totals[column] = totals[column].plus(string(financial.total) || '0');
      const tax = D(string(financial.tax) || '0');
      totals.gst = column === 'credits' ? totals.gst.minus(tax) : totals.gst.plus(tax);
    }
    if (rows.length < size) break;
    after = rows[rows.length - 1].id;
  }
  return [
    ['Gross invoiced', totals.gross], ['Credit notes', totals.credits], ['Debit notes', totals.debits],
    ['Net invoiced', totals.gross.plus(totals.debits).minus(totals.credits)], ['Net GST', totals.gst],
  ].map(([label, value]) => ({ label: String(label), value: D(value).toFixed(2), unit: 'INR' }));
}

export const pendingStatuses = ['PENDING_VERIFICATION', 'PENDING_APPROVAL', 'PENDING_CLEARANCE'] as const;

export const paymentRows = async (c: ReportContext): Promise<Report> => {
  const selected = c.filters.status;
  const pending = c.measure === 'pending';
  const collection = !pending && (!selected || collectionStatuses.some(value => value === selected));
  const lifecycle = collection ? {
    confirmedAt: { not: null }, status: { in: [...collectionStatuses] },
    ...collectionPeriod(c.period.labels.from, c.period.labels.to),
  } : {
    effectiveDate: c.activity === false ? undefined : c.period.dates,
    status: pending ? { in: [...pendingStatuses] } : undefined,
  };
  const agreement = c.filters.project && !collection ? await paymentProjectAgreement(c, { id: c.filters.project }, c.exporting) : undefined;
  const where: Prisma.PaymentRecordWhereInput = { AND: [await payments(c, c.exporting), lifecycle, { agreement }] };
  if (c.filters.project && collection) return attributedPaymentRows(c, where, c.filters.project);
  const rows = await c.tx.paymentRecord.findMany({ where, take: c.size, skip: c.skip, orderBy: [{ effectiveDate: 'desc' }, { id: 'desc' }], select: {
    effectiveDate: true, clearedAt: true, status: true, amount: true, currency: true, methodKind: true,
    client: { select: { displayName: true } },
  } });
  return { total: await c.tx.paymentRecord.count({ where }), rows: rows.map(row => ({
    Effective: collection ? paymentCollectionDateStr(row) : date(row.effectiveDate), Client: row.client.displayName, Status: row.status,
    Method: row.methodKind, Currency: row.currency, 'Recorded amount': row.amount.toFixed(2),
  })) };
};

async function attributedPaymentRows(c: ReportContext, where: Prisma.PaymentRecordWhereInput, projectId: string): Promise<Report> {
  const { tx, actor, access, period } = c;
  const permission = c.exporting ? 'payments.export' : 'payments.reports';
  const [invoices, agreements] = await Promise.all([
    access.payments.invoiceLookupWhere(tx, actor, permission), access.payments.agreementLookupWhere(tx, actor, permission),
  ]);
  const sums = new Map<string, ReturnType<typeof D>>();
  const rows: Report['rows'] = [];
  let after: string | undefined;
  let total = 0;
  for (;;) {
    const batch = await tx.paymentRecord.findMany({ where: { AND: [where, { id: { gt: after } }] }, take: 500,
      orderBy: { id: 'asc' }, select: { id: true, amount: true, methodKind: true, clearedAt: true, status: true,
        currency: true, effectiveDate: true, agreementId: true, gstAdvanceSnapshot: true, client: { select: { displayName: true } } } });
    const allocated = new Map<string, ReturnType<typeof D>>();
    for (const slice of await buildPaymentSlices(tx, batch, period.labels.to, { invoices, agreements })) {
      if (slice.projectId === projectId)
        allocated.set(slice.paymentId, (allocated.get(slice.paymentId) ?? D()).plus(slice.gross.toString()));
    }
    for (const row of batch) {
      const amount = allocated.get(row.id);
      if (!amount?.gt(0)) continue;
      const unit = row.currency;
      sums.set(unit, (sums.get(unit) ?? D()).plus(amount));
      if (total >= c.skip && rows.length < c.size) rows.push({
        Effective: paymentCollectionDateStr(row), Client: row.client.displayName, Status: row.status,
        Method: row.methodKind, Currency: unit, 'Attributed amount': amount.toFixed(2),
      });
      total++;
    }
    if (batch.length < 500) break;
    after = batch[batch.length - 1].id;
  }
  return { rows, total, summary: [...sums].map(([unit, value]) => ({ label: 'Attributed collections', unit, value: value.toFixed(2) })) };
}
