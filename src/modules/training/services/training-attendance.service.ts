import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma, TrainingAttendanceStatus, TrainingBatch } from '../../../generated/prisma/client';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { bad, choice, dateOnly, idText, nullableText, object, pageNumbers, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { TrainingAccessService, trainingHistory } from './training-access.service';
import { enrollmentEnd } from '../repositories/training-conflicts.repository';
import { isoDay, trainingDay } from '../utils/training-dates.util';
import { trainingPermissions as p } from '../constants/training-permissions.constants';

const statuses = ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED', 'LEAVE'] as const;
export const attendanceWindow = (start: Date, end: Date, from?: Date, to?: Date) => ({
  gte: from && from > start ? from : start, lte: to && to < end ? to : end,
});

async function attendanceCalendar(tx: Tx, batch: TrainingBatch, day: { gte?: Date; lte?: Date }, placementId?: string) {
  const daily = batch.attendanceBasis === 'DAILY';
  const [marks, completed, dailyDates] = await Promise.all([
    tx.trainingAttendance.findMany({ where: { batchId: batch.id, placementId, day,
      sessionId: daily ? null : { not: null } }, select: { status: true, slot: true, placementId: true } }),
    tx.trainingSession.findMany({ where: { batchId: batch.id, status: 'COMPLETED', localDay: day },
      select: { id: true, localDay: true } }),
    daily ? tx.trainingAttendance.findMany({ where: { batchId: batch.id, day, sessionId: null },
      distinct: ['day'], select: { day: true } }) : [],
  ]);
  const slots = new Map(completed.map(row => [daily ? isoDay(row.localDay) : row.id, row.localDay]));
  for (const row of dailyDates) slots.set(isoDay(row.day), row.day);
  const byPlacement = new Map<string, typeof marks>();
  for (const mark of marks) {
    const placed = byPlacement.get(mark.placementId) ?? [];
    placed.push(mark);
    byPlacement.set(mark.placementId, placed);
  }
  return { slots, byPlacement };
}

type ProgressWindow = { id: string; batchId: string; start: Date; end: Date };
type AttendanceCalendar = {
  slots: Map<string, Date>;
  byPlacement: Map<string, { status: TrainingAttendanceStatus; slot: string; day?: Date }[]>;
};

function tallyAttendance(calendar: AttendanceCalendar, placementId: string,
  start: Date, end: Date) {
  const slots = new Set([...calendar.slots].filter(([, date]) => date >= start && date <= end).map(([slot]) => slot));
  const marks = calendar.byPlacement.get(placementId) ?? [];
  const tally: Record<TrainingAttendanceStatus, number> = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, LEAVE: 0 };
  for (const mark of marks) if (slots.has(mark.slot) && (!mark.day || mark.day >= start && mark.day <= end)) tally[mark.status]++;
  const recorded = Object.values(tally).reduce((sum, n) => sum + n, 0);
  return { ...tally, expected: slots.size, unmarked: slots.size - recorded };
}

export async function attendanceStats(tx: Tx, batch: TrainingBatch, placementId: string,
  startsOn: Date, endsOn: Date, from?: Date, to?: Date) {
  const day = attendanceWindow(startsOn, endsOn, from, to);
  const calendar = await attendanceCalendar(tx, batch, day, placementId);
  return tallyAttendance(calendar, placementId, day.gte, day.lte);
}

export async function progressAttendance(tx: Tx, batches: Map<string, TrainingBatch>, windows: ProgressWindow[]) {
  const stats = new Map<string, AttendanceStats>();
  if (!windows.length) return stats;
  const ids = [...new Set(windows.map(row => row.batchId))];
  const dailyIds = ids.filter(id => batches.get(id)?.attendanceBasis === 'DAILY');
  const sessionIds = ids.filter(id => !dailyIds.includes(id));
  const day = { gte: new Date(Math.min(...windows.map(row => +row.start))), lte: new Date(Math.max(...windows.map(row => +row.end))) };
  const basis: Prisma.TrainingAttendanceWhereInput[] = [
    { batchId: { in: dailyIds }, sessionId: null }, { batchId: { in: sessionIds }, sessionId: { not: null } },
  ];
  const [marks, completed, dailyDates] = await Promise.all([
    tx.trainingAttendance.findMany({ where: { placementId: { in: windows.map(row => row.id) }, day, OR: basis },
      select: { batchId: true, placementId: true, status: true, slot: true, day: true } }),
    tx.trainingSession.findMany({ where: { batchId: { in: ids }, status: 'COMPLETED', localDay: day },
      select: { batchId: true, id: true, localDay: true } }),
    dailyIds.length ? tx.trainingAttendance.groupBy({ by: ['batchId', 'day'],
      where: { batchId: { in: dailyIds }, day, sessionId: null } }) : [],
  ]);
  const calendars = new Map<string, AttendanceCalendar>(ids.map(id => [id, { slots: new Map(), byPlacement: new Map() }]));
  const daily = new Set(dailyIds);
  for (const row of completed) calendars.get(row.batchId)!.slots.set(daily.has(row.batchId) ? isoDay(row.localDay) : row.id, row.localDay);
  for (const row of dailyDates) calendars.get(row.batchId)!.slots.set(isoDay(row.day), row.day);
  for (const row of marks) {
    const byPlacement = calendars.get(row.batchId)!.byPlacement;
    const existing = byPlacement.get(row.placementId) ?? [];
    existing.push(row);
    byPlacement.set(row.placementId, existing);
  }
  for (const row of windows) stats.set(row.id, tallyAttendance(calendars.get(row.batchId)!, row.id, row.start, row.end));
  return stats;
}

export type AttendanceStats = Awaited<ReturnType<typeof attendanceStats>>;
export function attendancePercent(stats: AttendanceStats) {
  const counted = stats.expected - stats.EXCUSED - stats.LEAVE;
  return counted ? (stats.PRESENT + stats.LATE) * 100 / counted : null;
}

@Injectable()
export class TrainingAttendanceService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: TrainingAccessService) {}

  read(actor: Actor, batchId: string, input: unknown) {
    const body = object(input, ['from', 'to', 'placementId', 'page', 'limit']);
    const from = body.from ? dateOnly(body.from, 'report start') : undefined;
    const to = body.to ? dateOnly(body.to, 'report end') : undefined;
    const id = body.placementId ? idText(body.placementId) : undefined;
    if (from && to && from > to) bad('attendance report dates');
    const { page, size, skip } = pageNumbers(body.page, body.limit);
    return this.txs.db.$transaction(async tx => {
      const batch = await this.access.batch(tx, actor, batchId);
      const [marks, total, placements, calendar] = await Promise.all([
        tx.trainingAttendance.findMany({ where: { batchId, placementId: id, day: { gte: from, lte: to } },
          orderBy: [{ day: 'desc' }, { id: 'asc' }], take: size, skip }),
        tx.trainingAttendance.count({ where: { batchId, placementId: id, day: { gte: from, lte: to } } }),
        tx.trainingPlacement.findMany({ where: { batchId, id },
          include: { enrollment: { select: { endsOn: true, participant: { select: { id: true, name: true } },
            changes: { where: { kind: 'EXTENSION' }, select: { effectiveOn: true }, orderBy: { effectiveOn: 'desc' }, take: 1 },
          } } }, orderBy: { id: 'asc' } }),
        attendanceCalendar(tx, batch, { gte: from, lte: to }, id),
      ]);
      const summaries = [];
      for (const row of placements) {
        const end = row.endsOn ?? row.enrollment.changes[0]?.effectiveOn ?? row.enrollment.endsOn;
        const stats = tallyAttendance(calendar, row.id, row.startsOn, end);
        summaries.push({ placementId: row.id, participant: row.enrollment.participant, ...stats, percent: attendancePercent(stats) });
      }
      const aggregate = summaries.reduce((sum, row) => {
        for (const status of statuses) sum[status] += row[status];
        sum.expected += row.expected;
        sum.unmarked += row.unmarked;
        return sum;
      }, { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, LEAVE: 0, expected: 0, unmarked: 0 });
      return { marks, total, page, limit: size, summaries, basis: batch.attendanceBasis,
        aggregate: { ...aggregate, percent: attendancePercent(aggregate) } };
    }, { timeout: 20000 });
  }

  mark(actor: Actor, batchId: string, input: unknown) {
    const body = object(input, ['day', 'sessionId', 'entries', 'reason']);
    const sessionId = body.sessionId ? idText(body.sessionId) : null;
    const suppliedDay = body.day ? dateOnly(body.day, 'attendance day') : null;
    if (!sessionId && !suppliedDay) bad('attendance day or session');
    if (!Array.isArray(body.entries) || !body.entries.length || body.entries.length > 250) bad('attendance entries');
    const entries = body.entries.map(value => {
      const entry = object(value, ['placementId', 'status', 'remarks']);
      return { placementId: idText(entry.placementId), status: choice(entry.status, statuses, 'attendance status'),
        remarks: nullableText(entry.remarks, 'attendance remarks', 2000) ?? null };
    });
    if (new Set(entries.map(entry => entry.placementId)).size !== entries.length) bad('unique attendance placements');
    const reason = nullableText(body.reason, 'correction reason', 2000) ?? null;
    return this.txs.write(async tx => {
      const batch = await this.access.batch(tx, actor, batchId, p.attendance, true);
      if (['CANCELLED', 'CLOSED'].includes(batch.status)) throw new ConflictException('This batch has been finalized.');
      const session = sessionId ? await tx.trainingSession.findUnique({ where: { id_batchId: { id: sessionId, batchId } } }) : null;
      if (sessionId && (!session || session.status !== 'COMPLETED' || suppliedDay && +suppliedDay !== +session.localDay))
        throw new ConflictException('Mark attendance against the completed session and its date.');
      const day = session?.localDay ?? suppliedDay!;
      const slot = sessionId ?? isoDay(day);
      if (day > trainingDay(new Date(), batch.timezone) || day < batch.plannedStart || day > batch.plannedEnd)
        bad('attendance date within the elapsed batch period');
      for (const entry of entries) {
        const placement = await this.access.placement(tx, batchId, entry.placementId);
        const enrollment = await tx.trainingEnrollment.findUniqueOrThrow({ where: { id: placement.enrollmentId },
          select: { endsOn: true, completedOn: true } });
        const end = placement.endsOn ?? await enrollmentEnd(tx, placement.enrollmentId, enrollment.endsOn);
        if (day < placement.startsOn || day > end) bad('attendance within the enrollment placement');
        if (enrollment.completedOn) throw new ConflictException('Attendance used in finalized completion cannot change.');
        const where = { placementId_slot: { placementId: entry.placementId, slot } };
        const old = await tx.trainingAttendance.findUnique({ where });
        if (old?.status === entry.status && old.remarks === entry.remarks) continue;
        if (old && !reason) requiredText(reason, 'correction reason', 2000);
        const saved = await tx.trainingAttendance.upsert({ where,
          create: { ...entry, day, slot, sessionId, batchId, markedById: actor.sub },
          update: { status: entry.status, remarks: entry.remarks, markedById: actor.sub } });
        await trainingHistory(tx, actor, batchId, old ? 'ATTENDANCE_CORRECTED' : 'ATTENDANCE_MARKED', {
          attendanceId: saved.id, placementId: entry.placementId, day: isoDay(day), sessionId,
          previous: old ? { status: old.status, remarks: old.remarks } : null,
          status: saved.status, remarks: saved.remarks, reason,
        });
      }
      return { count: entries.length };
    });
  }
}
