import { ConflictException } from '@nestjs/common';
import type { Prisma, TrainingBatch } from '../../../generated/prisma/client';
import type { Tx } from '../../settings/services/settings-store.service';
import { addDays, trainingDay } from '../utils/training-dates.util';

const activeSession = { not: 'CANCELLED' } as const;
const placementRange = (start: Date, end: Date): Prisma.TrainingPlacementWhereInput => ({
  startsOn: { lte: end }, OR: [{ endsOn: { gte: start } }, { endsOn: null, enrollment: { endsOn: { gte: start } } },
    { endsOn: null, enrollment: { changes: { some: { kind: 'EXTENSION', effectiveOn: { gte: start } } } } }],
});

export async function occupiedSeats(tx: Tx, batchId: string, date: Date) {
  return tx.trainingPlacement.count({ where: { batchId, ...placementRange(date, date) } });
}

export async function enrollmentEnd(tx: Tx, enrollmentId: string, originalEnd: Date) {
  const change = await tx.trainingEnrollmentChange.findFirst({ where: { enrollmentId, kind: 'EXTENSION' },
    orderBy: { effectiveOn: 'desc' }, select: { effectiveOn: true } });
  return change?.effectiveOn ?? originalEnd;
}

export async function assertSeat(tx: Tx, batch: TrainingBatch, participantId: string, start: Date, end: Date, exclude?: string) {
  const rows = await tx.trainingPlacement.findMany({
    where: { batchId: batch.id, id: { not: exclude }, ...placementRange(start, end) },
    include: { enrollment: { select: { endsOn: true, changes: { where: { kind: 'EXTENSION' },
      orderBy: { effectiveOn: 'desc' }, take: 1, select: { effectiveOn: true } } } } },
  });
  const events: [number, number][] = [];
  for (const row of rows) {
    const from = Math.max(+start, +row.startsOn);
    const to = Math.min(+end, +(row.endsOn ?? row.enrollment.changes[0]?.effectiveOn ?? row.enrollment.endsOn));
    if (from > to) continue;
    if (row.participantId === participantId) throw new ConflictException('This participant already occupies a seat for these dates.');
    events.push([from, 1], [+addDays(new Date(to), 1), -1]);
  }
  let occupied = 0;
  for (const [, delta] of events.sort(([a, x], [b, y]) => a - b || x - y)) {
    occupied += delta;
    if (occupied >= batch.capacity) throw new ConflictException('The batch has no available seat for these dates.');
  }
  const sessions = await tx.trainingSession.findMany({ where: { batchId: batch.id, status: activeSession,
    localDay: { gte: start, lte: end } }, select: { startsAt: true, endsAt: true } });
  for (const session of sessions)
    await assertParticipantConflict(tx, batch.id, [participantId], session.startsAt, session.endsAt);
}

export async function assertParticipantConflict(tx: Tx, batchId: string, participants: string[], start: Date, end: Date) {
  if (!participants.length) return;
  const others = await tx.trainingSession.findMany({ where: { batchId: { not: batchId }, status: activeSession,
    startsAt: { lt: end }, endsAt: { gt: start } },
    select: { batchId: true, localDay: true } });
  for (const other of others) {
    if (await tx.trainingPlacement.findFirst({ where: { batchId: other.batchId, participantId: { in: participants },
      ...placementRange(other.localDay, other.localDay) }, select: { id: true } }))
      throw new ConflictException('A participant has overlapping sessions.');
  }
}

export async function assertSessionConflict(tx: Tx, batch: TrainingBatch, trainerIds: string[], start: Date, end: Date, exclude?: string) {
  if (await tx.trainingSession.findFirst({ where: { id: { not: exclude }, status: activeSession,
    startsAt: { lt: end }, endsAt: { gt: start },
    OR: [{ batchId: batch.id }, { trainers: { some: { employeeId: { in: trainerIds } } } }] }, select: { id: true } }))
    throw new ConflictException('A trainer, mentor or batch has overlapping sessions.');
  const local = trainingDay(start, batch.timezone);
  const placements = await tx.trainingPlacement.findMany({ where: { batchId: batch.id, ...placementRange(local, local) },
    select: { participantId: true } });
  await assertParticipantConflict(tx, batch.id, placements.map(row => row.participantId), start, end);
}
