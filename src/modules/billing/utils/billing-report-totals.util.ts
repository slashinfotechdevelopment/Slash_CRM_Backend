import type { BillingKind } from '../../../generated/prisma/enums';
import { list, record, string } from '../../commercial-documents/utils/document-projection.util';
import { D, fixed } from '../../quotations/utils/quotation-calculation.util';

type Bucket = { label: string; gross: ReturnType<typeof D>; credits: ReturnType<typeof D>; debits: ReturnType<typeof D> };
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });

export function reportTotals(rows: { kind: BillingKind; issuedAt: Date | null; financial: unknown;
  client: { id: string; displayName: string } }[], dateLabel = (instant: Date) => day.format(instant)) {
  const daily = new Map<string, Bucket>(), monthly = new Map<string, Bucket>(), yearly = new Map<string, Bucket>();
  const clients = new Map<string, Bucket>(), services = new Map<string, Bucket>(), gst = new Map<string, Bucket>();
  const add = (target: Map<string, Bucket>, key: string, label: string, kind: BillingKind, value: string) => {
    if (!value) return;
    const bucket = target.get(key) ?? { label, gross: D(), credits: D(), debits: D() };
    const column = kind === 'CREDIT_NOTE' ? 'credits' : kind === 'DEBIT_NOTE' ? 'debits' : 'gross';
    bucket[column] = bucket[column].plus(value);
    target.set(key, bucket);
  };
  for (const row of rows) {
    if (!row.issuedAt) continue;
    const date = dateLabel(row.issuedAt), month = date.slice(0, 7), year = date.slice(0, 4);
    const financial = record(row.financial), amount = string(financial.total);
    add(daily, date, date, row.kind, amount);
    add(monthly, month, month, row.kind, amount);
    add(yearly, year, year, row.kind, amount);
    add(clients, row.client.id, row.client.displayName, row.kind, amount);
    for (const item of list(financial.lines).map(record)) {
      const description = string(item.description);
      if (description) add(services, description, description, row.kind, string(item.total));
      for (const part of list(item.gst).map(record)) {
        const label = string(part.kind);
        if (label) add(gst, label, label, row.kind, string(part.amount));
      }
    }
  }
  const done = (map: Map<string, Bucket>) => [...map.entries()].map(([key, row]) => ({ id: key, label: row.label,
    gross: fixed(row.gross), credits: fixed(row.credits), debits: fixed(row.debits),
    net: fixed(row.gross.plus(row.debits).minus(row.credits)) }));
  return { daily: done(daily), monthly: done(monthly), yearly: done(yearly), clients: done(clients),
    services: done(services), gst: done(gst) };
}
