import { Prisma, type NotificationDeliveryState } from '../../../generated/prisma/client';
import type { QueryContext, ReportContext } from '../utils/insight-query.util';
import { deliveryFilters, type Range } from './notification-report-scan.repository';
import { NotificationSourceScopeRepository } from './notification-source-scope.repository';

// Fall back to the existing scan when the date range contains many distinct sources.
const maximumGroups = 500;

type Source = { module: string; kind: string; recordId: string; sourceId: string | null };
type DeliveryGroup = Source & { eventType: string; channel: string; state: string; count: bigint; attempts: bigint };
type DeliveryRow = { eventAt: Date; module: string; eventType: string; channel: string; state: string; attempts: number };

export async function groupedEventCount(c: QueryContext, occurredAt: Range, visibility: NotificationSourceScopeRepository) {
  const { module, eventType, channel, status } = c.filters;
  if (channel || status) return undefined;
  // Authorization compares reference strings exactly. Group by their bytes to preserve that equality.
  const groups = await c.tx.$queryRaw<(Source & { count: bigint })[]>(Prisma.sql`
    SELECT MIN(module) AS module, MIN(kind) AS kind, MIN(record_id) AS recordId,
      MIN(source_id) AS sourceId, COUNT(*) AS count
    FROM notification_events
    WHERE occurred_at >= ${occurredAt.gte} AND occurred_at < ${occurredAt.lt}
      ${module ? Prisma.sql`AND module = ${module}` : Prisma.empty}
      ${eventType ? Prisma.sql`AND kind = ${eventType}` : Prisma.empty}
    GROUP BY CAST(module AS BINARY), CAST(kind AS BINARY), CAST(record_id AS BINARY), CAST(source_id AS BINARY)
    LIMIT ${maximumGroups + 1}
  `);
  if (groups.length > maximumGroups) return undefined;
  return (await visibility.filter(groups)).reduce((count, row) => count + Number(row.count), 0);
}

function deliveryConditions(c: QueryContext, eventAt: Range, allowed?: readonly NotificationDeliveryState[]) {
  const { module, eventType, channel, state } = deliveryFilters(c);
  return Prisma.sql`
    purged_at IS NULL AND event_at >= ${eventAt.gte} AND event_at < ${eventAt.lt}
    ${module ? Prisma.sql`AND module = ${module}` : Prisma.empty}
    ${eventType ? Prisma.sql`AND event_type = ${eventType}` : Prisma.empty}
    ${channel ? Prisma.sql`AND channel = ${channel}` : Prisma.empty}
    ${state ? Prisma.sql`AND state = ${state}` : Prisma.empty}
    ${allowed ? Prisma.sql`AND state IN (${Prisma.join(allowed)})` : Prisma.empty}
  `;
}

export async function groupedDeliveries(c: QueryContext, range: Range, visibility: NotificationSourceScopeRepository,
  allowed?: readonly NotificationDeliveryState[]) {
  const groups = await c.tx.$queryRaw<DeliveryGroup[]>(Prisma.sql`
    SELECT MIN(module) AS module, MIN(event_type) AS eventType, MIN(event_type) AS kind,
      MIN(record_id) AS recordId, MIN(source_id) AS sourceId,
      channel, state, COUNT(*) AS count, SUM(attempts) AS attempts
    FROM notification_deliveries
    WHERE ${deliveryConditions(c, range, allowed)}
    GROUP BY CAST(module AS BINARY), CAST(event_type AS BINARY), CAST(record_id AS BINARY),
      CAST(source_id AS BINARY), channel, state
    LIMIT ${maximumGroups + 1}
  `);
  if (groups.length > maximumGroups) return undefined;
  return (await visibility.filter(groups)).map(row => ({ ...row, count: Number(row.count), attempts: Number(row.attempts) }));
}

export async function groupedDeliveryPage(c: ReportContext, range: Range, groups: Source[],
  allowed?: readonly NotificationDeliveryState[]) {
  const byEvent = new Map<string, { module: string; kind: string; sourceId: string | null; records: Set<string> }>();
  for (const { module, kind, sourceId, recordId } of groups) {
    const key = JSON.stringify([module, kind, sourceId]);
    const group = byEvent.get(key) ?? { module, kind, sourceId, records: new Set<string>() };
    group.records.add(recordId);
    byEvent.set(key, group);
  }
  const accepted = [...byEvent.values()].map(({ module, kind, sourceId, records }) => Prisma.sql`(
    CAST(module AS BINARY) = CAST(${module} AS BINARY)
    AND CAST(event_type AS BINARY) = CAST(${kind} AS BINARY)
    AND CAST(source_id AS BINARY) <=> CAST(${sourceId} AS BINARY)
    AND CAST(record_id AS BINARY) IN (${Prisma.join([...records].map(id => Prisma.sql`CAST(${id} AS BINARY)`))})
  )`);
  return c.tx.$queryRaw<DeliveryRow[]>(Prisma.sql`
    SELECT event_at AS eventAt, module, event_type AS eventType, channel, state, attempts
    FROM notification_deliveries
    WHERE ${deliveryConditions(c, range, allowed)} AND (${Prisma.join(accepted, ' OR ')})
    ORDER BY event_at DESC, id DESC LIMIT ${c.size} OFFSET ${c.skip}
  `);
}
