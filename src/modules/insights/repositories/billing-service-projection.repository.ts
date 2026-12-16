import type { Prisma } from '../../../generated/prisma/client';
import { list, record, string } from '../../commercial-documents/utils/document-projection.util';
import { apportion, D } from '../../payments/utils/payment-values.util';
import type { Point, Report } from '../types/insight-contract.types';
import { type QueryContext, type ReportContext } from '../utils/insight-query.util';

type Attribution = { offeringId?: string; code?: string; title?: string; categoryId?: string };
type Context = Pick<QueryContext, 'tx' | 'access' | 'actor' | 'filters' | 'period'>;
const pick = (value: unknown) => {
  const row = record(value), offering = record(row.offering), category = record(row.category);
  return { offeringId: string(offering.id), code: string(offering.code), title: string(offering.title),
    categoryId: string(category.id) };
};
function identity(line: string, source: string, evidence: unknown, issued: unknown): Attribution {
  if (source === 'DEAL') return pick(record(evidence).catalog);
  const document = source === 'CHANGE_ORDER' ? record(evidence).document : issued;
  const frozen = list(record(document).items).map(record).find(item => string(record(item.item).key) === line);
  if (!frozen) return {};
  const catalog = record(frozen.catalog);
  return { ...pick(catalog.catalog), offeringId: string(record(frozen.item).offeringId) || pick(catalog.catalog).offeringId };
}

export async function* serviceLines(c: Context, where: Prisma.BillingInvoiceWhereInput) {
  let after: string | undefined;
  for (;;) {
    const documents = await c.tx.billingInvoice.findMany({
      where: { AND: [where, { id: { gt: after } }] }, orderBy: { id: 'asc' }, take: 250,
      select: { id: true, number: true, kind: true, status: true, issuedAt: true, financial: true,
        claims: { orderBy: { lineId: 'asc' }, select: { total: true, snapshot: true, line: { select: {
          lineKey: true, agreement: { select: { source: true, snapshot: true, acceptance: {
            select: { revision: { select: { issuedSnapshot: true } } },
          } } },
        } } } },
      },
    });
    const prepared = documents.map(doc => ({
      doc, claims: doc.claims.map(claim => {
        const agreement = claim.line.agreement;
        return { claim, ref: identity(claim.line.lineKey, agreement.source, record(agreement.snapshot).evidence,
          agreement.acceptance?.revision.issuedSnapshot) };
      }),
    }));
    const refs = prepared.flatMap(row => row.claims.map(claim => claim.ref));
    const ids = [...new Set(refs.flatMap(ref => ref.offeringId || []))];
    const codes = [...new Set(refs.flatMap(ref => ref.code || []))];
    const catalog = ids.length || codes.length ? await c.tx.serviceOffering.findMany({
      where: { OR: [{ id: { in: ids } }, { code: { in: codes } }] },
      select: { id: true, code: true, title: true, category: { select: { id: true, name: true } } },
    }) : [];
    const byId = new Map(catalog.map(row => [row.id, row]));
    const byCode = new Map(catalog.map(row => [row.code, row]));
    const frozenCategoryIds = [...new Set(refs.flatMap(ref => ref.categoryId || []))];
    const categoryNames = new Map((frozenCategoryIds.length ? await c.tx.serviceCategory.findMany({
      where: { id: { in: frozenCategoryIds } }, select: { id: true, name: true },
    }) : []).map(row => [row.id, row.name]));
    for (const { doc, claims } of prepared) {
      const financial = record(doc.financial);
      const currency = string(financial.currency) || 'INR';
      const total = D(string(financial.total) || '0');
      const sign = doc.kind === 'CREDIT_NOTE' ? -1 : 1;
      if (!claims.length) {
        yield { doc, currency, sign, amount: total, tax: D(string(financial.tax) || '0'), offering: null, category: null };
        continue;
      }
      const portions = apportion(total, claims.map(row => row.claim.total));
      for (const [index, { claim, ref }] of claims.entries()) {
        const mapped = ref.offeringId ? byId.get(ref.offeringId) : ref.code ? byCode.get(ref.code) : undefined;
        const offering = ref.offeringId || mapped ? { id: ref.offeringId || mapped!.id, name: ref.title || mapped?.title || ref.code || 'Offering' } : null;
        const category = ref.categoryId ? { id: ref.categoryId, name: categoryNames.get(ref.categoryId) ?? 'Recorded category' }
          : mapped?.category ?? null;
        yield { doc, currency, sign, amount: portions[index], tax: D(string(record(claim.snapshot).tax) || '0'), offering, category };
      }
    }
    if (documents.length < 250) return;
    after = documents[documents.length - 1].id;
  }
}

export async function serviceSummary(c: QueryContext, scope: Prisma.BillingInvoiceWhereInput, prior = false): Promise<Point[]> {
  const where = { AND: [scope, { status: 'ISSUED' as const,
    issuedAt: prior ? c.period.previousTimestamps : c.period.timestamps,
    kind: { in: ['INVOICE', 'BILL_OF_SUPPLY', 'DEBIT_NOTE', 'CREDIT_NOTE'] as const },
  }] } as Prisma.BillingInvoiceWhereInput;
  const groups = new Map<string, { label: string; unit: string; value: ReturnType<typeof D> }>();
  for await (const row of serviceLines(c, where)) {
    if (!matchesSelection(c, row)) continue;
    for (const [prefix, target] of [['Offering', row.offering], ['Category', row.category]] as const) {
      const key = prefix + '/' + (target?.id ?? '') + '/' + row.currency;
      const entry = groups.get(key) ?? { label: prefix + ' / ' + (target?.name ?? 'Unattributed'), unit: row.currency, value: D() };
      entry.value = entry.value.plus(row.amount.mul(row.sign));
      groups.set(key, entry);
    }
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label) || a.unit.localeCompare(b.unit))
    .map(row => ({ ...row, value: row.value.toFixed(2) }));
}

type ServiceLine = { offering: { id: string; name: string } | null; category: { id: string; name: string } | null };
const matchesSelection = (c: Context, row: ServiceLine) =>
  (!c.filters.offering || row.offering?.id === c.filters.offering) && (!c.filters.serviceCategory || row.category?.id === c.filters.serviceCategory);

export async function serviceBillingReport(c: ReportContext, where: Prisma.BillingInvoiceWhereInput): Promise<Report> {
  const rows: Report['rows'] = [];
  const groups = new Map<string, { gross: ReturnType<typeof D>; credit: ReturnType<typeof D>; debit: ReturnType<typeof D>; tax: ReturnType<typeof D> }>();
  let total = 0;
  for await (const row of serviceLines(c, where)) {
    if (!matchesSelection(c, row)) continue;
    const entry = groups.get(row.currency) ?? { gross: D(), credit: D(), debit: D(), tax: D() };
    if (row.doc.kind === 'CREDIT_NOTE') entry.credit = entry.credit.plus(row.amount);
    else if (row.doc.kind === 'DEBIT_NOTE') entry.debit = entry.debit.plus(row.amount);
    else entry.gross = entry.gross.plus(row.amount);
    entry.tax = entry.tax.plus(row.tax.mul(row.sign));
    groups.set(row.currency, entry);
    if (total >= c.skip && rows.length < c.size) rows.push({ Document: row.doc.number, Kind: row.doc.kind,
      Issued: row.doc.issuedAt ? c.period.dateLabel(row.doc.issuedAt) : null, Offering: row.offering?.name ?? 'Unattributed', Category: row.category?.name ?? 'Unattributed',
      Currency: row.currency, 'Signed line amount': row.amount.mul(row.sign).toFixed(2), 'Signed GST': row.tax.mul(row.sign).toFixed(2) });
    total++;
  }
  return { total, rows, summary: [...groups].flatMap(([unit, entry]) => [
    ['Gross invoiced', entry.gross], ['Credit notes', entry.credit], ['Debit notes', entry.debit],
    ['Net invoiced', entry.gross.plus(entry.debit).minus(entry.credit)], ['Net GST', entry.tax],
  ].map(([label, value]) => ({ label: String(label), value: D(value).toFixed(2), unit }))) };
}
