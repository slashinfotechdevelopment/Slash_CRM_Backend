import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { BillingKind, BillingStatus } from '../../../generated/prisma/enums';
import { D, fixed } from '../../quotations/utils/quotation-calculation.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { choice, dateOnly, idText, nullableText, object, pageNumbers } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { reportTotals } from '../utils/billing-report-totals.util';
import { BillingAccessService, p } from './billing-access.service';

@Injectable()
export class BillingReadsService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: BillingAccessService) {}

  agreements(actor: Actor, query: unknown) {
    const body = object(query, ['page', 'limit', 'search', 'clientId']);
    const { page, size, skip } = pageNumbers(body.page, body.limit);
    const search = nullableText(body.search, 'search', 100);
    return this.txs.db.$transaction(async tx => {
      const where: Prisma.BillingAgreementWhereInput = { AND: [await this.access.agreementFilter(tx, actor),
        { clientId: body.clientId ? idText(body.clientId) : undefined },
        search ? { OR: [{ client: { displayName: { contains: search } } }, { originKey: { contains: search } }] } : {}] };
      const [items, total] = await Promise.all([tx.billingAgreement.findMany({ where, skip, take: size,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true, source: true, originKey: true, clientId: true, createdAt: true,
          client: { select: { displayName: true } }, lines: { select: { id: true, lineKey: true, total: true, reserved: true, billed: true, reduction: true } } } }),
      tx.billingAgreement.count({ where })]);
      return { items, total, page, limit: size };
    });
  }

  detail(actor: Actor, id: string) {
    return this.txs.db.$transaction(tx => this.access.invoice(tx, actor, idText(id)));
  }

  documents(actor: Actor, query: unknown) {
    const body = object(query, ['page', 'limit', 'kind', 'status', 'search', 'clientId']);
    const { page, size, skip } = pageNumbers(body.page, body.limit);
    const search = nullableText(body.search, 'search', 100);
        const kind = typeof body.kind === 'string' && body.kind ?
      { in: body.kind.split(',').map(value => choice(value, Object.values(BillingKind), 'document type')) } : undefined;
    const status = body.status ? choice(body.status, Object.values(BillingStatus), 'document status') : undefined;
    return this.txs.db.$transaction(async tx => {
      const where: Prisma.BillingInvoiceWhereInput = { AND: [await this.access.invoiceFilter(tx, actor),
        { clientId: body.clientId ? idText(body.clientId) : undefined, kind, status },
        search ? { OR: [{ number: { contains: search } }, { client: { displayName: { contains: search } } }] } : {}] };
      const [rows, total] = await Promise.all([tx.billingInvoice.findMany({ where, skip, take: size,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true, kind: true, status: true, financial: true, number: true, version: true, createdAt: true,
          client: { select: { displayName: true } }, dueOn: true, issuedAt: true } }), tx.billingInvoice.count({ where })]);
      const items = rows.map(({ financial, ...row }) => ({ ...row, total: string(record(financial).total) }));
      return { items, total, page, limit: size };
    });
  }

  async register(actor: Actor, query: unknown, exporting = false, maximum?: number, transaction?: Tx, filter?: Prisma.BillingInvoiceWhereInput) {
    return (await this.registerPeriods(actor, query, exporting, maximum, transaction, filter)).current;
  }

  registerComparison(actor: Actor, query: unknown, prior: { from: string; to: string }, maximum: number,
    transaction: Tx, filter?: Prisma.BillingInvoiceWhereInput, windows?: RegisterWindows) {
    return this.registerPeriods(actor, query, false, maximum, transaction, filter, prior, windows);
  }

  private registerPeriods(actor: Actor, query: unknown, exporting: boolean, maximum?: number, transaction?: Tx,
    filter?: Prisma.BillingInvoiceWhereInput, prior?: { from: string; to: string }, windows?: RegisterWindows) {
    const body = object(query, ['clientId', 'from', 'to']);
    const currentDates = windows?.current ?? issuedRange(body.from, body.to);
    const priorDates = windows?.previous ?? (prior ? issuedRange(prior.from, prior.to) : undefined);
    const read = async (tx: Tx) => {
      const reports = await this.access.invoiceFilter(tx, actor, p.report);
      const where: Prisma.BillingInvoiceWhereInput = { AND: [reports,
        exporting ? await this.access.invoiceFilter(tx, actor, p.export) : {}, filter ?? {},
        { status: 'ISSUED', clientId: body.clientId ? idText(body.clientId) : undefined,
          kind: { in: ['INVOICE', 'BILL_OF_SUPPLY', 'DEBIT_NOTE', 'CREDIT_NOTE'] }, OR: [{ issuedAt: currentDates }, ...(priorDates ? [{ issuedAt: priorDates }] : [])] }] };
      const rows = await tx.billingInvoice.findMany({ where, take: maximum === undefined ? undefined : (priorDates ? 2 * maximum : maximum) + 1, orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
        select: { id: true, kind: true, number: true, financial: true, issuedAt: true,
          client: { select: { id: true, displayName: true } } } });
      const current = priorDates ? rows.filter(row => inRange(row.issuedAt, currentDates)) : rows;
      const previous = priorDates ? rows.filter(row => inRange(row.issuedAt, priorDates)) : [];
      if (maximum !== undefined && (current.length > maximum || previous.length > maximum))
        throw new BadRequestException('Narrow the Billing report filters.');
      return { current: summarizeRegister(current, windows?.dateLabel), previous: summarizeRegister(previous, windows?.dateLabel) };
    };
    return transaction ? read(transaction) : this.txs.db.$transaction(read, { timeout: 20000 });
  }
}

type RegisterWindows = { current: { gte: Date; lt: Date }; previous: { gte: Date; lt: Date }; dateLabel: (instant: Date) => string };

function issuedRange(from: unknown, to: unknown) {
  const first = from ? dateOnly(from, 'register start') : undefined;
  const last = to ? dateOnly(to, 'register end') : undefined;
  return { gte: first && new Date(+first - 19800000), lt: last && new Date(+last + 66600000) };
}

function inRange(date: Date | null, range: ReturnType<typeof issuedRange>) {
  return date !== null && (!range.gte || date >= range.gte) && (!range.lt || date < range.lt);
}

function summarizeRegister(rows: { id: string; kind: BillingKind; number: string | null; financial: unknown;
  issuedAt: Date | null; client: { id: string; displayName: string } }[], dateLabel?: (instant: Date) => string) {
  const totals = { gross: D(), credits: D(), debits: D() };
  const items = rows.map(({ financial, ...row }) => {
    const value = record(financial);
    const total = string(value.total);
    if (row.kind === 'CREDIT_NOTE') totals.credits = totals.credits.plus(total);
    else if (row.kind === 'DEBIT_NOTE') totals.debits = totals.debits.plus(total);
    else totals.gross = totals.gross.plus(total);
    return { ...row, total, tax: string(value.tax), taxEffect: string(value.taxEffect) };
  });
  return { items, grouped: reportTotals(rows, dateLabel), gross: fixed(totals.gross), credits: fixed(totals.credits), debits: fixed(totals.debits),
    net: fixed(totals.gross.plus(totals.debits).minus(totals.credits)) };
}
