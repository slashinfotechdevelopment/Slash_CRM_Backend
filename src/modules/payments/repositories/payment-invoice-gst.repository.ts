import { ConflictException } from '@nestjs/common';
import { list, record, string } from '../../commercial-documents/utils/document-projection.util';
import type { Tx } from '../../settings/services/settings-store.service';
import { D, fixed } from '../utils/payment-values.util';

type Decimal = ReturnType<typeof D>;

function components(snapshot: unknown) {
  return list(record(snapshot).components).map(record);
}

export async function invoiceAdvanceGst(tx: Tx, invoiceId: string) {
  const adjustments = await tx.paymentAllocation.findMany({
    where: { invoiceId, eventType: { in: ['ADVANCE_APPLY', 'ADVANCE_UNAPPLY'] },
      payment: { confirmedAt: { not: null }, isSimulated: false } },
    select: { eventType: true, gstAdjustmentSnapshot: true },
  });
  const byKind = new Map<string, Decimal>();
  let total = D();
  for (const event of adjustments) {
    const snapshot = record(event.gstAdjustmentSnapshot);
    const sign = event.eventType === 'ADVANCE_APPLY' ? 1 : -1;
    total = total.plus(D(string(snapshot.taxAdjusted) || '0').mul(sign));
    for (const component of components(snapshot)) {
      const kind = string(component.kind);
      const current = byKind.get(kind) ?? D();
      byKind.set(kind, current.plus(D(string(component.amount) || '0').mul(sign)));
    }
  }
  return { total, byKind };
}

export async function assertInvoiceAdvanceGst(
  tx: Tx, invoice: { id: string; financial: unknown }, snapshot: unknown,
) {
  const financial = record(invoice.financial);
  const applied = await invoiceAdvanceGst(tx, invoice.id);
  const availableByKind = new Map<string, Decimal>();
  for (const line of list(financial.lines)) {
    for (const component of list(record(line).gst).map(record)) {
      const kind = string(component.kind);
      availableByKind.set(kind, (availableByKind.get(kind) ?? D()).plus(D(string(component.amount) || '0')));
    }
  }
  for (const component of components(snapshot)) {
    const kind = string(component.kind);
    const amount = D(string(component.amount) || '0');
    const available = (availableByKind.get(kind) ?? D()).minus(applied.byKind.get(kind) ?? D());
    if (!availableByKind.has(kind) || amount.gt(available)) {
      throw new ConflictException('Advance GST does not match the remaining invoice tax by component.');
    }
  }
  const remaining = D(string(financial.tax) || '0').minus(applied.total);
  if (D(string(record(snapshot).taxAdjusted) || '0').gt(remaining)) {
    throw new ConflictException('Advance GST exceeds remaining invoice tax of INR ' + fixed(remaining) + '.');
  }
}
