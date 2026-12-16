import { optionalScope } from '../services/insight-access.service';
import type { Report } from '../types/insight-contract.types';
import { date, iso, type ReportContext } from '../utils/insight-query.util';
import { deals, leads } from './sales-scope.repository';

export async function followupRows(c: ReportContext): Promise<Report> {
  const where = { lead: await leads(c), status: 'PENDING' as const, assignedToId: c.filters.employee };
  const [rows, total, overdue] = await Promise.all([
    c.tx.leadFollowUp.findMany({ where, skip: c.skip, take: c.size, orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
      select: { scheduledAt: true, lead: { select: { leadCode: true } } } }),
    c.tx.leadFollowUp.count({ where }),
    c.tx.leadFollowUp.count({ where: { ...where, scheduledAt: { lt: c.period.now } } }),
  ]);
  return { total, rows: rows.map(row => ({ Lead: row.lead.leadCode, Scheduled: iso(row.scheduledAt),
    Overdue: row.scheduledAt < c.period.now ? 'Yes' : 'No' })), summary: [{ label: 'Overdue follow-ups', value: overdue }] };
}

export async function salesOutcomes(c: ReportContext): Promise<Report> {
  const { tx, period } = c;
  const lead = { AND: [await leads(c), { leadDate: period.dates, status: { in: ['LOST', 'UNQUALIFIED'] as ('LOST' | 'UNQUALIFIED')[] } }] };
  const { status: _status, ...filters } = c.filters;
  const scopedDeals = c.grants.can('deals.view') ? await optionalScope(deals({ ...c, filters })) : null;
  const deal = scopedDeals ? { AND: [scopedDeals, { cancelledAt: period.timestamps, status: 'CANCELLED' as const }] } : null;
  const [leadTotal, dealTotal] = await Promise.all([tx.lead.count({ where: lead }), deal ? tx.deal.count({ where: deal }) : 0]);
  const leadRows = c.skip < leadTotal ? await tx.lead.findMany({ where: lead, skip: c.skip, take: c.size,
    orderBy: [{ leadDate: 'desc' }, { id: 'desc' }], select: { leadCode: true, status: true, leadDate: true, lostReason: true } }) : [];
  const dealRows = deal && leadRows.length < c.size ? await tx.deal.findMany({ where: deal, skip: Math.max(0, c.skip - leadTotal),
    take: c.size - leadRows.length, orderBy: [{ cancelledAt: 'desc' }, { id: 'desc' }],
    select: { code: true, cancellationReason: true, cancelledAt: true } }) : [];
  return { total: leadTotal + dealTotal, rows: [
    ...leadRows.map(row => ({ Record: row.leadCode, Outcome: row.status, Cohort: 'Lead date', Date: date(row.leadDate), Reason: row.lostReason })),
    ...dealRows.map(row => ({ Record: row.code, Outcome: 'CANCELLED', Cohort: 'Cancellation date', Date: date(row.cancelledAt), Reason: row.cancellationReason })),
  ], summary: [{ label: 'Lost and unqualified leads', value: leadTotal }, { label: 'Cancelled deals', value: dealTotal }] };
}
