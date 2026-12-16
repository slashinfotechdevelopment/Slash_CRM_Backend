import { createHash } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { D } from '../../quotations/utils/quotation-calculation.util';
import type { Metrics, QueryContext, ReportContext, WidgetContext } from '../utils/insight-query.util';
import { iso, wants } from '../utils/insight-query.util';
import { deals } from './sales-scope.repository';

export async function confirmationCohort(c: QueryContext, where: Prisma.DealWhereInput, confirmedAt?: QueryContext['period']['timestamps']) {
  const { tx } = c;
  const rows = await tx.deal.findMany({ where: { AND: [where, { confirmedAt: confirmedAt ?? { not: null } }] },
    orderBy: [{ confirmedAt: 'desc' }, { id: 'asc' }],
    select: { id: true, code: true, status: true, confirmedAt: true, cancelledAt: true, catalogSnapshot: true, confirmationSnapshot: true, currency: true, customerPayable: true }, take: 5001 });
  if (rows.length > 5000) throw new BadRequestException('Narrow the Deal attribution filters to 5,000 confirmations or fewer.');
  const owners = rows.length ? await tx.auditLog.findMany({
    where: { module: 'deals', entityType: 'DEAL', action: 'STATUS_CHANGE', entityId: { in: rows.map(row => row.id) },
      newValues: { path: '$.status', equals: 'CONFIRMED' } },
    select: { entityId: true, newValues: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 5001,
  }) : [];
  if (owners.length > 5000) throw new BadRequestException('Narrow the Deal attribution filters.');
  const atConfirmation = new Map<string, ReturnType<typeof record>>();
  for (const row of owners) {
    if (row.entityId && !atConfirmation.has(row.entityId)) atConfirmation.set(row.entityId, record(row.newValues));
  }
  return { rows, atConfirmation };
}

const dimensions = ['employee', 'department', 'service'] as const;
type Dimension = typeof dimensions[number];
const labels = {
  ACTIVE: 'Current confirmed value',
  GROSS: 'Historical gross confirmations',
  CANCELLED: 'Subsequently cancelled confirmations',
} as const;
type Mode = keyof typeof labels;
const modes = Object.keys(labels) as Mode[];
export const attributionParts = modes.map(id => ({ id, name: labels[id] }));

export function attributionPart(id: string) {
  const [mode, dimension, token] = id.split('-');
  if (!modes.includes(mode as Mode) || (dimension !== undefined &&
    (!dimensions.includes(dimension as Dimension) || !/^[a-f0-9]{20}$/.test(token ?? '') || id.split('-').length !== 3))) return null;
  return { mode: mode as Mode, dimension: dimension as Dimension | undefined, token };
}

function includes(mode: Mode, status: string) {
  return mode === 'GROSS' || (mode === 'ACTIVE' ? status === 'CONFIRMED' || status === 'COMPLETED' : status === 'CANCELLED');
}

async function contributors(c: QueryContext, where: Prisma.DealWhereInput, range: QueryContext['period']['timestamps']) {
  const { rows, atConfirmation } = await confirmationCohort(c, where, range);
  const { employee, department } = c.filters;
  return rows.flatMap(row => {
    const owner = atConfirmation.get(row.id);
    const employeeId = string(owner?.assignedToId), departmentId = string(owner?.departmentId);
    if (employee && employeeId !== employee || department && departmentId !== department) return [];
    const snapshot = record(row.confirmationSnapshot);
    const offering = record(record(snapshot.catalog ?? row.catalogSnapshot).offering);
    return [{ ...row, employeeId, departmentId, ownerRecorded: Boolean(owner),
      offering: string(offering.title) || 'Offering snapshot unavailable',
      offeringKey: string(offering.id) || string(offering.code) || string(offering.title),
      currency: string(snapshot.currency) || row.currency, amount: D(string(snapshot.customerPayable) || row.customerPayable) }];
  });
}

type Contributor = Awaited<ReturnType<typeof contributors>>[number];
const groupKey = (row: Contributor, dimension: Dimension) => dimension === 'service' ? row.offeringKey
  : dimension === 'department' ? row.departmentId : row.employeeId || (row.ownerRecorded ? 'unassigned' : '');
const bucketToken = (row: Contributor, dimension: Dimension) =>
  createHash('sha256').update(JSON.stringify([groupKey(row, dimension), row.currency])).digest('hex').slice(0, 20);

export async function confirmedAttribution(c: WidgetContext, where: Prisma.DealWhereInput): Promise<Metrics> {
  const { tx, period } = c;
  const bucketed = async (range: typeof period.timestamps) => {
    const rows = await contributors(c, where, range);
    const [users, departments] = await Promise.all([
      wants(c, 'employee') ? tx.user.findMany({ where: { id: { in: [...new Set(rows.map(row => row.employeeId).filter(Boolean))] },
        userType: { code: 'EMPLOYEE' } }, select: { id: true, name: true } }) : [],
      wants(c, 'department') ? tx.department.findMany({ where: { id: { in: [...new Set(rows.map(row => row.departmentId).filter(Boolean))] } },
        select: { id: true, name: true } }) : [],
    ]);
    const names = new Map(users.map(row => [row.id, row.name]));
    const depts = new Map(departments.map(row => [row.id, row.name]));
    const result: Metrics = {};
    for (const dimension of dimensions) {
      if (!wants(c, dimension)) continue;
      const series = modes.flatMap(mode => {
        const buckets = new Map<string, { label: string; currency: string; count: number; value: ReturnType<typeof D> }>();
        for (const row of rows) {
          if (!includes(mode, row.status)) continue;
          const token = bucketToken(row, dimension);
          const label = dimension === 'service' ? row.offering : dimension === 'department'
            ? depts.get(row.departmentId) ?? 'Department history unavailable'
            : names.get(row.employeeId) ?? (row.ownerRecorded ? 'Unassigned at confirmation' : 'Assignment history unavailable');
          const bucket = buckets.get(token) ?? { label, currency: row.currency, count: 0, value: D() };
          bucket.count++;
          bucket.value = bucket.value.plus(row.amount);
          buckets.set(token, bucket);
        }
        return [...buckets].sort(([, a], [, b]) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, 20)
          .map(([token, row]) => ({ label: labels[mode] + ' / ' + row.label + ' (' + row.count + ')',
            value: row.value.toFixed(2), unit: row.currency, filter: { part: [mode, dimension, token].join('-') } }));
      });
      result[dimension] = { points: series,
        note: 'Current confirmed value includes confirmed and completed Deals. Historical gross uses the original confirmation date and assignment. Cancellations are shown separately.' };
    }
    return result;
  };
  const current = await bucketed(period.timestamps);
  const previous = await bucketed(period.previousTimestamps);
  return Object.fromEntries(Object.entries(current).map(([key, metric]) => [key, { ...metric, previous: previous[key].points }]));
}

export async function attributedDealRows(c: ReportContext) {
  const { employee: _employee, department: _department, ...filters } = c.filters;
  const selected = attributionPart(c.filters.part ?? 'ACTIVE');
  if (!selected) throw new BadRequestException('Choose a valid Deal attribution cohort.');
  const { mode, dimension, token } = selected;
  const cohort = await contributors(c, await deals({ ...c, filters }), c.period.timestamps);
  const matches = cohort.filter(row => includes(mode, row.status) &&
    (!dimension || token === bucketToken(row, dimension)));
  const sums = new Map<string, ReturnType<typeof D>>();
  for (const row of matches) sums.set(row.currency, (sums.get(row.currency) ?? D()).plus(row.amount));
  return { total: matches.length,
    summary: [...sums].map(([unit, value]) => ({ label: labels[mode], unit, value: value.toFixed(2) })),
    rows: matches.slice(c.skip, c.skip + c.size).map(row => ({
      Deal: row.code, Status: row.status, Confirmed: iso(row.confirmedAt), Cancelled: iso(row.cancelledAt),
      Currency: row.currency, 'Customer payable': row.amount.toFixed(2), Cohort: labels[mode],
    })) };
}
