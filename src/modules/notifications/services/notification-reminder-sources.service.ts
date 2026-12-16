import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PaymentAllocationsService } from '../../payments/services/payment-allocations.service';
import { D } from '../../payments/utils/payment-values.util';
import type { Tx } from '../../settings/services/settings-store.service';

type Anchor = { recordId: string; sourceId: string; value: Date };
type Source = { table: string; record: string; id: string; anchor: string; predicate: string; local?: boolean };
const candidateSources: Record<string, Source> = {
  'leads.followup_due': { table: 'lead_follow_ups f JOIN leads l ON l.id=f.lead_id', record: 'f.lead_id', id: 'f.id',
    anchor: 'f.scheduled_at', predicate: "f.status='PENDING' AND l.deleted_at IS NULL" },
  'tasks.due': { table: 'tasks t', record: 't.id', id: 't.id', anchor: 't.due_date',
    local: true, predicate: "t.deleted_at IS NULL AND t.status NOT IN ('COMPLETED','CANCELLED')" },
  'projects.milestone_due': { table: 'project_milestones m JOIN projects p ON p.id=m.project_id', record: 'm.project_id',
    id: 'm.id', anchor: 'm.planned_end', local: true, predicate: "m.status NOT IN ('COMPLETED','CANCELLED') AND p.status NOT IN ('COMPLETED','CANCELLED','CLOSED')" },
  'attendance.missing_checkout': { table: 'attendance_sessions s JOIN attendance_records r ON r.id=s.attendance_record_id',
    record: 'r.id', id: 's.id', anchor: 'TIMESTAMP(DATE_ADD(r.attendance_date,INTERVAL r.is_overnight_snapshot DAY),r.shift_end_time_snapshot)',
    local: true, predicate: "s.status='ACTIVE' AND s.check_out_at IS NULL AND s.raw_check_out_at IS NULL" },
  'training.upcoming_session': { table: 'training_sessions s JOIN training_batches b ON b.id=s.batch_id', record: 's.batch_id', id: 's.id',
    anchor: 's.starts_at', predicate: "s.status='SCHEDULED' AND b.status NOT IN ('COMPLETED','CANCELLED','CLOSED')" },
  'quotations.expiry': { table: 'quotation_revisions q', record: 'q.quotation_id', id: 'q.id', anchor: 'q.valid_until',
    local: true, predicate: "q.current=1 AND q.status='ISSUED'" },
  'billing.payment_due': { table: 'billing_invoices i', record: 'i.id', id: 'i.id', anchor: 'i.due_on',
    local: true, predicate: "i.status='ISSUED' AND i.kind IN ('INVOICE','BILL_OF_SUPPLY','DEBIT_NOTE')" },
  'quotations.approval_reminder': { table: 'quotation_revisions q', record: 'q.quotation_id', id: 'q.id', anchor: 'q.updated_at',
    predicate: "q.current=1 AND q.status='PENDING_APPROVAL'" },
  'billing.approval_reminder': { table: 'billing_invoices i', record: 'i.id', id: 'i.id',
    anchor: "COALESCE((SELECT MAX(n.occurred_at) FROM notification_events n WHERE n.record_id=i.id AND n.kind='billing.approval_required'),i.created_at)",
    predicate: "i.status='PENDING_APPROVAL'" },
  'payments.approval_reminder': { table: 'payment_records p', record: 'p.id', id: 'p.id',
    anchor: 'COALESCE(p.verified_at,p.recorded_at)', predicate: "p.is_simulated=0 AND p.status IN ('PENDING_VERIFICATION','PENDING_APPROVAL')" },
};

function wallParts(value: Date, zone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, hourCycle: 'h23', year: 'numeric',
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(value).filter(p => p.type !== 'literal');
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value);
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'), value.getUTCMilliseconds());
}

export function wallTimeToInstant(value: Date, zone: string) {
  const wall = value.getTime();
  let instant = wall;
  for (let step = 0; step < 3; step++) {
    const offset = wallParts(new Date(instant), zone) - instant;
    const next = wall - offset;
    if (next === instant) break;
    instant = next;
  }
  return new Date(instant);
}

@Injectable()
export class NotificationReminderSourcesService {
  constructor(private readonly balances: PaymentAllocationsService) {}

  async timezone(tx: Tx) {
    const zone = (await tx.organizationGeneralSettings.findUnique({ where: { profileId: 1 }, select: { timezone: true } }))?.timezone;
    if (!zone) return 'Asia/Kolkata';
    try { new Intl.DateTimeFormat('en', { timeZone: zone }); return zone; }
    catch { return 'Asia/Kolkata'; }
  }

  async between(tx: Tx, kind: string, zone: string, from: Date, until: Date, afterId: string) {
    const source = candidateSources[kind];
    if (!source) return [];
    const start = source.local ? new Date(wallParts(from, zone)) : from;
    const finish = source.local ? new Date(wallParts(until, zone)) : until;
    const result = await this.query(tx, source, Prisma.sql`
      AND (${Prisma.raw(source.anchor)} > ${start}
        OR (${Prisma.raw(source.anchor)} = ${start} AND ${Prisma.raw(source.id)} > ${afterId}))
      AND ${Prisma.raw(source.anchor)} <= ${finish}`, 100);
    const balances = kind === 'billing.payment_due' && result.length ?
      await this.balances.balancesMap(tx, result.map(row => row.recordId)) : null;
    return result.map(row => ({
      ...row, anchor: source.local ? wallTimeToInstant(row.value, zone) : row.value,
      eligible: balances ? D(balances.get(row.recordId)?.outstanding ?? '0').gt(0) : true,
    }));
  }

  async current(tx: Tx, kind: string, recordId: string, sourceId: string, zone: string) {
    const source = candidateSources[kind];
    if (!source) return null;
    const [row] = await this.query(tx, source,
      Prisma.sql`AND ${Prisma.raw(source.id)}=${sourceId} AND ${Prisma.raw(source.record)}=${recordId}`, 1);
    if (!row) return null;
    if (kind === 'billing.payment_due') {
      const invoice = (await this.balances.balancesMap(tx, [recordId])).get(recordId);
      if (!invoice || !D(invoice.outstanding).gt(0)) return null;
    }
    return source.local ? wallTimeToInstant(row.value, zone) : row.value;
  }

  private query(tx: Tx, source: Source, conditions: Prisma.Sql, limit: number) {
    // Source expressions come only from the closed registry above. Time bounds and IDs are parameters.
    return tx.$queryRaw<Anchor[]>(Prisma.sql`SELECT ${Prisma.raw(source.record)} AS recordId,
      ${Prisma.raw(source.id)} AS sourceId, ${Prisma.raw(source.anchor)} AS value
      FROM ${Prisma.raw(source.table)} WHERE ${Prisma.raw(source.predicate)} ${conditions}
      ORDER BY ${Prisma.raw(source.anchor)}, ${Prisma.raw(source.id)} LIMIT ${limit}`);
  }
}
