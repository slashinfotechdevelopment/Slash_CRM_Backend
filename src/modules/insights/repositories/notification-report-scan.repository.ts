import { NotificationChannel, NotificationDeliveryState } from '../../../generated/prisma/enums';
import { status, type QueryContext } from '../utils/insight-query.util';
import { NotificationSourceScopeRepository } from './notification-source-scope.repository';

export type Range = QueryContext['period']['timestamps'];
const batchSize = 500;

export async function* visibleEvents(c: QueryContext, occurredAt: Range, visibility = new NotificationSourceScopeRepository(c)) {
  const { tx, filters: { module, eventType, channel, status: state } } = c;
  let after: { id: string; occurredAt: Date } | undefined;
  for (;;) {
    const batch = await tx.notificationEvent.findMany({
      where: { occurredAt, module, kind: eventType,
        OR: after ? [{ occurredAt: { lt: after.occurredAt } }, { occurredAt: after.occurredAt, id: { lt: after.id } }] : undefined },
      select: { id: true, kind: true, module: true, recordId: true, sourceId: true, occurredAt: true },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }], take: batchSize,
    });
    const matching = channel || state ? await tx.notificationDelivery.groupBy({
      by: ['eventId'], where: { eventId: { in: batch.map(row => row.id) },
        channel: status(channel, NotificationChannel), state: status(state, NotificationDeliveryState), purgedAt: null },
    }) : null;
    const delivered = matching ? new Set(matching.map(row => row.eventId)) : null;
    const refs = delivered ? batch.filter(row => delivered.has(row.id)) : batch;
    const allowed = new Set((await visibility.filter(refs)).map(row => row.id));
    yield batch.filter(row => allowed.has(row.id));
    if (batch.length < batchSize) return;
    after = batch[batch.length - 1];
  }
}

export async function countEvents(c: QueryContext, range: Range, visibility?: NotificationSourceScopeRepository) {
  let count = 0;
  for await (const batch of visibleEvents(c, range, visibility)) count += batch.length;
  return count;
}

export function deliveryFilters(c: QueryContext) {
  const { filters } = c;
  return { module: filters.module, eventType: filters.eventType,
    state: status(filters.status, NotificationDeliveryState), channel: status(filters.channel, NotificationChannel) };
}

export async function* visibleDeliveries(c: QueryContext, eventAt: Range, visibility = new NotificationSourceScopeRepository(c)) {
  const { tx } = c;
  const where = { ...deliveryFilters(c), eventAt, purgedAt: null };
  let after: { id: string; eventAt: Date } | undefined;
  for (;;) {
    const batch = await tx.notificationDelivery.findMany({
      where: { ...where,
        OR: after ? [{ eventAt: { lt: after.eventAt } }, { eventAt: after.eventAt, id: { lt: after.id } }] : undefined },
      orderBy: [{ eventAt: 'desc' }, { id: 'desc' }], take: batchSize,
      select: { id: true, eventType: true, module: true, recordId: true, sourceId: true,
        eventAt: true, channel: true, state: true, attempts: true },
    });
    const refs = batch.map(row => ({ ...row, kind: row.eventType }));
    const allowed = new Set((await visibility.filter(refs)).map(row => row.id));
    yield batch.filter(row => allowed.has(row.id));
    if (batch.length < batchSize) return;
    after = batch[batch.length - 1];
  }
}

export function createDeliveryTotals() {
  const groups = new Map<string, { module: string; channel: string; state: string; count: number }>();
  const states = new Map<string, number>();
  let count = 0;
  let attempts = 0;
  return {
    add(row: { module: string; channel: string; state: string; attempts: number }, rows = 1) {
      const { module, channel, state } = row;
      const key = [module, channel, state].join('/');
      const group = groups.get(key) ?? { module, channel, state, count: 0 };
      group.count += rows;
      groups.set(key, group);
      states.set(state, (states.get(state) ?? 0) + rows);
      count += rows;
      attempts += row.attempts;
    },
    summary: () => ({ count, attempts, groups, states }),
  };
}

export async function deliveryTotals(c: QueryContext, range: Range, visibility?: NotificationSourceScopeRepository) {
  const totals = createDeliveryTotals();
  for await (const batch of visibleDeliveries(c, range, visibility)) {
    for (const row of batch) totals.add(row);
  }
  return totals.summary();
}
