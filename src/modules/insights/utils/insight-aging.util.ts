import type { PaymentReportsService } from '../../payments/services/payment-reports.service';
import type { QueryContext } from './insight-query.util';

type Aging = ReturnType<PaymentReportsService['outstandingAndAging']>;
export type AgingCache = Map<string, Aging>;

export function insightAging(c: QueryContext, finance: PaymentReportsService, clientId?: string, exporting = false) {
  const asOfDate = c.period.today.toISOString().slice(0, 10);
  const permission = exporting ? 'payments.export' : 'payments.reports';
  const key = JSON.stringify([c.actor.sub, permission, clientId, asOfDate]);
  const cached = c.agingCache?.get(key);
  if (cached) return cached;
  const scoped = finance.outstandingAndAging(c.actor, { clientId, asOfDate }, permission, 5000, c.tx);
  c.agingCache?.set(key, scoped);
  return scoped;
}
