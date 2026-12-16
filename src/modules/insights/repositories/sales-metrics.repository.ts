import { salesStaffActivity } from './sales-performance.repository';
import { confirmedAttribution } from './sales-attribution.repository';
import { optionalScope } from '../services/insight-access.service';
import { D } from '../../quotations/utils/quotation-calculation.util';
import { distribution, points } from '../types/insight-contract.types';
import { countTrend, iso, total, wants, type Metrics, type SourceQuery } from '../utils/insight-query.util';
import { clients, deals, leads, quotes } from './sales-scope.repository';

export const leadMetrics: SourceQuery = async c => {
  const { tx, period } = c;
  const where = await leads(c);
  const data: Metrics = {};
  if (wants(c, 'overview', 'conversion')) {
    const counts = async (range: typeof period.dates) => {
      const scope = { AND: [where, { leadDate: range }] };
      const all = await tx.lead.count({ where: scope });
      const converted = await tx.lead.count({ where: { ...scope, convertedAt: { not: null } } });
      return { all, converted, conversion: all ? D(converted).div(all).mul(100).toFixed(2) + '%' : null };
    };
    const current = await counts(period.dates), prior = await counts(period.previousDates);
    data.overview = { points: points({ Leads: current.all }), previous: points({ Leads: prior.all }) };
    data.conversion = { points: points({ 'Converted leads': current.converted, 'Lead cohort': current.all, Conversion: current.conversion }),
      previous: points({ 'Converted leads': prior.converted, 'Lead cohort': prior.all, Conversion: prior.conversion }) };
  }
  if (wants(c, 'sources')) {
    const sources = async (leadDate: typeof period.dates) => distribution(await tx.lead.groupBy({
      by: ['source'], where: { ...where, leadDate }, _count: true,
    }), row => row.source);
    data.sources = { points: (await sources(period.dates)).map(point => ({ ...point, filter: { leadSource: point.label } })),
      previous: await sources(period.previousDates) };
  }
  if (wants(c, 'pipeline')) {
    const groups = await tx.lead.groupBy({ by: ['pipelineStageId'], where, _count: true,
      orderBy: { _count: { pipelineStageId: 'desc' } }, take: 30 });
    const rows = await tx.pipelineStage.findMany({ where: { id: { in: groups.flatMap(row => row.pipelineStageId ?? []) } },
      select: { id: true, name: true } });
    const labels = new Map(rows.map(row => [row.id, row.name]));
    data.pipeline = { points: distribution(groups, row => labels.get(row.pipelineStageId ?? '') ?? 'Unstaged') };
  }
  if (wants(c, 'lost')) {
    const { status: _status, ...filters } = c.filters;
    const dealScope = c.grants.can('deals.view') ? await optionalScope(deals({ ...c, filters })) : null;
    const outcomes = async (leadDate: typeof period.dates, cancelledAt: typeof period.timestamps) => {
      const leadGroups = await tx.lead.groupBy({ by: ['status', 'lostReason'],
        where: { AND: [where, { leadDate, status: { in: ['LOST', 'UNQUALIFIED'] } }] },
        _count: true, orderBy: [{ _count: { lostReason: 'desc' } }, { status: 'asc' }, { lostReason: 'asc' }], take: 20 });
      const dealGroups = dealScope ? await tx.deal.groupBy({ by: ['cancellationReason'],
        where: { AND: [dealScope, { cancelledAt, status: 'CANCELLED' }] }, _count: true,
        orderBy: [{ _count: { cancellationReason: 'desc' } }, { cancellationReason: 'asc' }], take: 20 }) : [];
      return [...distribution(leadGroups, row => row.status + ' / ' + (row.lostReason || 'No reason recorded')),
        ...distribution(dealGroups, row => 'Deal cancellation / ' + (row.cancellationReason || 'No reason recorded'))];
    };
    data.lost = { points: await outcomes(period.dates, period.timestamps),
      previous: await outcomes(period.previousDates, period.previousTimestamps),
      note: 'Lead outcomes use the lead-date cohort. Deal cancellations use their cancellation date.' };
  }
  if (wants(c, 'followups', 'personal')) {
    const pendingScope = { lead: where, status: 'PENDING' as const, assignedToId: c.personal ? c.actor.sub : c.filters.employee };
    const pending = await tx.leadFollowUp.count({ where: pendingScope });
    const overdue = await tx.leadFollowUp.count({ where: { ...pendingScope, scheduledAt: { lt: period.now } } });
    const upcoming = await tx.leadFollowUp.findFirst({ where: { ...pendingScope, scheduledAt: { gte: period.now } },
      orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }], select: { scheduledAt: true } });
    const next = points({ 'Pending follow-ups': pending, 'Overdue follow-ups': overdue, 'Next follow-up': iso(upcoming?.scheduledAt) });
    data.followups = { points: next };
    if (wants(c, 'personal')) data.personal = { points: [...points({ 'Assigned leads': await tx.lead.count({ where }) }), ...next] };
  }
  return data;
};

export const dealMetrics: SourceQuery = async c => {
  const { tx, period } = c;
  const where = await deals(c);
  const result: Metrics = {};
  if (wants(c, 'overview', 'personal')) {
    const group = await tx.deal.groupBy({ by: ['status'], where, _count: true });
    const state = { points: [...points({ Deals: total(group) }), ...distribution(group, row => row.status).map(point => ({ ...point, filter: { status: point.label } }))] };
    const values = await tx.deal.groupBy({ by: ['status', 'currency'], where: { AND: [where, {
      status: { in: ['DRAFT', 'CANCELLED'] },
    }] }, _sum: { customerPayable: true } });
    result.overview = { points: [...state.points, ...values.map(row => ({
      label: row.status === 'CANCELLED' ? 'Cancelled value' : 'Pipeline value / ' + row.status,
      value: row._sum.customerPayable?.toFixed(2) ?? '0.00', unit: row.currency,
    }))] };
    result.personal = state;
    if (wants(c, 'personal') && c.grants.can('quotations.view')) {
      const quote = await (c.salesScope?.quote() ?? c.access.quote(tx, c.actor));
      const pending = await tx.quotationRevision.count({ where: { current: true,
        status: { in: ['DRAFT', 'PENDING_APPROVAL', 'APPROVED'] },
        quotation: { AND: [quote, { deal: where }] } } });
      result.personal.points.push(...points({ 'Quotations in preparation': pending }));
    }
  }
  if (wants(c, 'confirmed')) {
    const summary = async (range: typeof period.timestamps) => {
      const group = await tx.deal.groupBy({ by: ['currency'], where: { AND: [where, { confirmedAt: range, status: { in: ['CONFIRMED', 'COMPLETED'] } }] },
        _sum: { customerPayable: true }, _count: true });
      return [...points({ 'Confirmed deals': total(group) }), ...group.map(row => ({
        label: 'Confirmed value', unit: row.currency, value: row._sum.customerPayable?.toFixed(2) ?? '0.00',
      }))];
    };
    const state = { points: await summary(period.timestamps), previous: await summary(period.previousTimestamps) };
    result.confirmed = state;

  }
  if (wants(c, 'trend')) result.trend = { points: await countTrend(period, confirmedAt => tx.deal.count({
    where: { AND: [where, { confirmedAt, status: { in: ['CONFIRMED', 'COMPLETED'] } }] },
  })), note: 'Confirmation dates for deals currently confirmed or completed.' };
  if (wants(c, 'employee', 'department', 'service')) {
    const { employee: _employee, department: _department, ...filters } = c.filters;
    Object.assign(result, await confirmedAttribution(c, await deals({ ...c, filters })));
    for (const key of ['employee', 'department'] as const) {
      const metric = result[key];
      if (!metric) continue;
      const [current, prior] = await Promise.all([salesStaffActivity(c, key), salesStaffActivity(c, key, true)]);
      metric.points.push(...current);
      metric.previous?.push(...prior);
      metric.note += ' Lead and quotation cohorts use current assignments and their own record dates.';
    }
  }
  return result;
};

export const clientMetrics: SourceQuery = async c => {
  const where = await clients(c), { tx, period } = c;
  const current = await tx.client.count({ where: { ...where, createdAt: period.timestamps } });
  const previous = await tx.client.count({ where: { ...where, createdAt: period.previousTimestamps } });
  const extra: Record<string, number | null> = {};
  const authorizedDeals = c.grants.can('deals.view') ? await optionalScope(c.salesScope?.deal() ?? c.access.deal(tx, c.actor)) : null;
  if (authorizedDeals) {
    const groups = await tx.deal.groupBy({ by: ['clientId'], where: { AND: [authorizedDeals,
      { client: where, confirmedAt: period.timestamps }] },
      having: { id: { _count: { gte: 2 } } }, _count: true, orderBy: { clientId: 'asc' }, take: 5001 });
    extra['Clients with multiple confirmations'] = groups.length > 5000 ? null : groups.length;
  }
  return { acquisition: { points: points({ 'Clients created': current, ...extra }), previous: points({ 'Clients created': previous }) } };
};

export const quoteMetrics: SourceQuery = async c => {
  const where = await quotes(c);
  const group = await c.tx.quotationRevision.groupBy({ by: ['status', 'currency'], where, _count: true, _sum: { grandTotal: true } });
  const counts = new Map<string, number>();
  for (const row of group) counts.set(row.status, (counts.get(row.status) ?? 0) + row._count);
  return { overview: { points: [...points({ Quotations: total(group) }),
    ...[...counts].map(([status, value]) => ({ label: status, value, filter: { status } })),
    ...group.map(row => ({ label: row.status + ' value', value: row._sum.grandTotal?.toFixed(2) ?? '0.00',
      unit: row.currency, filter: { status: row.status, part: row.currency } }))] } };
};
