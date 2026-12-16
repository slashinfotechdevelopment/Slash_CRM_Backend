import { BadRequestException } from '@nestjs/common';
import { choice, idText, object, pageNumbers } from '../../settings/utils/settings-input.util';
import type { InsightPeriod } from '../utils/insight-period.util';

export const sections = {
  'my-work': 'My Work', management: 'Management Overview', sales: 'Sales', development: 'Development',
  training: 'Training', hr: 'HR', finance: 'Finance', support: 'Support', notifications: 'Notifications',
} as const;
export type Section = keyof typeof sections;
export const sectionKeys = Object.keys(sections) as Section[];
export const insightPermissions = { manage: 'insights.manage', reports: 'insights.reports', export: 'insights.export' };
export const filterKeys = ['employee', 'department', 'client', 'serviceType', 'serviceCategory', 'offering', 'plan', 'project', 'batch', 'leadSource', 'status', 'module', 'channel', 'eventType', 'method', 'supportCategory', 'priority', 'agingBucket', 'part'] as const;
export type FilterKey = typeof filterKeys[number];
export type Filters = Partial<Record<FilterKey, string>>;
export type Point = { label: string; value: number | string | null; unit?: string; filter?: Filters; range?: { from: string; to: string }; drillDown?: string; report?: string };
export type Metric = { points: Point[]; previous?: Point[]; note?: string; links?: { label: string; path: string }[] };
export type WidgetDefinition = {
  key: string; section: Section; label: string; source: string; measure: string; description: string;
  visualization: 'numbers' | 'distribution' | 'list'; mode: 'snapshot' | 'activity'; report?: string;
  tab?: 'courses' | 'internships'; configurable: boolean; position: number;
};
export type Row = Record<string, string | number | null>;
export type Report = { total: number; rows: Row[]; summary?: Point[] };
export type MeasureContext = { period: InsightPeriod; filters: Filters };
export const points = (values: Record<string, Point['value']>): Point[] =>
  Object.entries(values).map(([label, value]) => ({ label, value }));
export const distribution = <T extends { _count: number }>(rows: T[], label: (row: T) => string): Point[] =>
  rows.map(row => ({ label: label(row), value: row._count }));

export function readInsightQuery(input: unknown, paginated = false) {
  const query = object(input, ['period', 'from', 'to', 'training', ...filterKeys, ...(paginated ? ['page', 'limit'] : [])]);
  const filters: Filters = {};
  for (const key of filterKeys) {
    const value = query[key];
    if (value === undefined) continue;
    if (key === 'status' || key === 'leadSource' || key === 'serviceType' || key === 'module' || key === 'channel' || key === 'eventType' || key === 'method' || key === 'agingBucket' || key === 'part') {
      if (typeof value !== 'string' || !/^[+._a-zA-Z0-9-]{1,60}$/.test(value)) throw new BadRequestException('Invalid ' + key + '.');
      filters[key] = value;
    } else filters[key] = idText(value);
  }
  const training = query.training === undefined ? undefined : choice(query.training, ['courses', 'internships'] as const, 'training tab');
  const page = paginated ? pageNumbers(query.page, query.limit) : { page: 1, size: 25, skip: 0 };
  if (page.skip > 10000) throw new BadRequestException('Narrow the report filters to continue.');
  return { query, filters, training, ...page };
}
