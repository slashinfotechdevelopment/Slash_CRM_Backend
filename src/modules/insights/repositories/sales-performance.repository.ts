import { D } from '../../quotations/utils/quotation-calculation.util';
import { optionalScope } from '../services/insight-access.service';
import type { Point } from '../types/insight-contract.types';
import { type QueryContext, type WidgetContext } from '../utils/insight-query.util';
import { leads, quotes } from './sales-scope.repository';

export function salesLeadCohort(c: QueryContext, prior = false) {
  return leads({ ...c, filters: { ...c.filters, status: undefined } }).then(scope => ({
    AND: [scope, { leadDate: prior ? c.period.previousDates : c.period.dates }],
  }));
}

export async function salesQuoteCohort(c: QueryContext, prior = false) {
  return { ...await quotes(c), quotationDate: prior ? c.period.previousDates : c.period.dates };
}

export async function salesStaffActivity(c: WidgetContext, by: 'employee' | 'department', prior = false): Promise<Point[]> {
  const { tx, grants, filters } = c;
  const field = by === 'employee' ? 'assignedToId' : 'departmentId';
  const cohort = grants.can('leads.view') ? await optionalScope(salesLeadCohort(c, prior)) : null;
  const quoteScope = grants.can('quotations.view')
    ? await optionalScope(salesQuoteCohort({ ...c, filters: { ...filters, status: undefined } }, prior)) : null;
  const [counts, converted, quotations] = await Promise.all([
    cohort ? tx.lead.groupBy({ by: [field], where: cohort, _count: true }) : [],
    cohort ? tx.lead.groupBy({ by: [field], where: { AND: [cohort, { convertedAt: { not: null } }] }, _count: true }) : [],
    quoteScope ? tx.quotationRevision.findMany({ where: quoteScope,
      select: { status: true, currency: true, grandTotal: true,
        quotation: { select: { assignedToId: true, departmentId: true } } } }) : [],
  ]);
  const id = { in: [...new Set([...counts.flatMap(row => row[field] ?? []), ...quotations.flatMap(row => row.quotation[field] ?? [])])] };
  const names = new Map((by === 'employee' ? await tx.user.findMany({ where: { id }, select: { id: true, name: true } })
    : await tx.department.findMany({ where: { id }, select: { id: true, name: true } })).map(row => [row.id, row.name]));
  const countsConverted = new Map(converted.map(row => [row[field], row._count]));
  const people = counts.sort((a, b) => b._count - a._count || (a[field] ?? '').localeCompare(b[field] ?? '')).slice(0, 20);
  const leadPoints = people.flatMap(row => {
    const name = names.get(row[field] ?? '') ?? 'Unassigned';
    const done = countsConverted.get(row[field]) ?? 0;
    const links = row[field] ? { report: 'sales-staff-leads', filter: { [by]: row[field] } } : {};
    return [{ label: name + ' / Leads in cohort', value: row._count, ...links },
      { label: name + ' / Converted leads', value: done, ...links, filter: row[field] ? { [by]: row[field], part: 'CONVERTED' } : undefined },
      { label: name + ' / Lead conversion', value: D(done).div(row._count).mul(100).toFixed(2), unit: '%', ...links }];
  });
  const quoteGroups = new Map<string, { owner: string; name: string; status: string; currency: string; amount: ReturnType<typeof D>; count: number }>();
  for (const row of quotations) {
    const id = row.quotation[field] ?? '';
    const key = [id, row.status, row.currency].join('/');
    const group = quoteGroups.get(key) ?? { owner: id, name: names.get(id) ?? 'Unassigned', status: row.status,
      currency: row.currency, amount: D(), count: 0 };
    group.amount = group.amount.plus(row.grandTotal);
    group.count++;
    quoteGroups.set(key, group);
  }
  return [...leadPoints, ...[...quoteGroups.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 20).map(row => ({ label: row.name + ' / ' + row.status + ' quotations (' + row.count + ')',
      value: row.amount.toFixed(2), unit: row.currency,
      ...(row.owner ? { report: 'sales-staff-quotes', filter: { [by]: row.owner, status: row.status, part: row.currency } } : {}),
    }))];
}
