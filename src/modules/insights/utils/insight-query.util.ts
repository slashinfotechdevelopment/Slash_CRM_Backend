import type { dashboardSalesScope } from '../repositories/sales-scope.repository';
import type { AgingCache } from './insight-aging.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { choice } from '../../settings/utils/settings-input.util';
import type { Grants, InsightAccessService } from '../services/insight-access.service';
import type { Filters, Metric, Section, WidgetDefinition } from '../types/insight-contract.types';
import type { InsightPeriod } from './insight-period.util';

export type QueryContext = { tx: Tx; actor: Actor; access: InsightAccessService; grants: Grants; period: InsightPeriod;
  filters: Filters; salesScope?: ReturnType<typeof dashboardSalesScope>; agingCache?: AgingCache; training?: 'courses' | 'internships'; personal: boolean };
export type WidgetContext = QueryContext & { widgets: WidgetDefinition[] };
export type Metrics = Record<string, Metric>;
export type SourceQuery = (context: WidgetContext) => Promise<Metrics>;
export type ReportContext = QueryContext & { skip: number; size: number; exporting: boolean; activity?: boolean; measure?: string; section?: Section };

export const wants = (c: WidgetContext, ...measures: string[]) => c.widgets.some(widget => measures.includes(widget.measure));
export const status = <T extends string>(value: string | undefined, choices: Record<string, T>) =>
  value ? choice(value, Object.values(choices), 'status') : undefined;

export const iso = (value: Date | null | undefined) => value?.toISOString() ?? null;
export const date = (value: Date | null | undefined) => iso(value)?.slice(0, 10) ?? null;
export const hrs = (seconds: number | null | undefined) => ((seconds ?? 0) / 3600).toFixed(2);
export const total = <T extends { _count: number }>(rows: T[]) => rows.reduce((sum, row) => sum + row._count, 0);

export async function countTrend(period: InsightPeriod, count: (range: InsightPeriod['timestamps']) => Promise<number>) {
  const { gte, lt } = period.dates;
  const day = 86400000;
  const step = Math.ceil((lt.getTime() - gte.getTime()) / day / 8) * day;
  const points = [];
  for (let start = gte.getTime(); start < lt.getTime(); start += step) {
    const a = new Date(start);
    const b = new Date(Math.min(start + step, lt.getTime()));
    const countInBucket = await count(period.toTimestamps({ gte: a, lt: b }));
    const label = a.toISOString().slice(0, 10) + (step > day ? ' – ' + new Date(+b - day).toISOString().slice(0, 10) : '');
    points.push({ label, value: countInBucket, range: { from: a.toISOString().slice(0, 10), to: new Date(+b - day).toISOString().slice(0, 10) } });
  }
  return points;
}