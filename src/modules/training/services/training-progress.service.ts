import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma, TrainingBatch } from '../../../generated/prisma/client';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { bad, choice, dateOnly, idText, nullableText, object, pageNumbers, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { TrainingAccessService, trainingHistory } from './training-access.service';
import { attendancePercent, attendanceStats, type AttendanceStats } from './training-attendance.service';
import { json } from './training-commercial.service';
import { enrollmentEnd } from '../repositories/training-conflicts.repository';
import { trainingDay } from '../utils/training-dates.util';
import { trainingPermissions as p } from '../constants/training-permissions.constants';
import { calculateProgress, placementProgressPage, progressInclude } from '../repositories/training-progress-projection.repository';

export async function enrollmentAttendance(tx: Tx, enrollmentId: string, end: Date, from?: Date, to?: Date) {
  const placements = await tx.trainingPlacement.findMany({ where: { enrollmentId }, include: { batch: true } });
  const tallies = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, LEAVE: 0, expected: 0, unmarked: 0 };
  for (const placement of placements) {
    const stats = await attendanceStats(tx, placement.batch, placement.id, placement.startsOn, placement.endsOn ?? end, from, to);
    for (const key of Object.keys(tallies) as (keyof AttendanceStats)[]) tallies[key] += stats[key];
  }
  return { ...tallies, percent: attendancePercent(tallies) };
}

@Injectable()
export class TrainingProgressService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: TrainingAccessService) {}

  summary(actor: Actor, batchId: string, input: unknown, activeOnly = false, transaction?: Tx) {
    const body = object(input, ['page', 'limit', 'placementId']);
    const { page, size, skip } = pageNumbers(body.page, body.limit);
    const placementId = body.placementId ? idText(body.placementId) : undefined;
    const read = async (tx: Tx) => {
      const batch = await this.access.batch(tx, actor, batchId);
      const where = { batchId, id: placementId, activeSlot: activeOnly ? 1 : undefined };
      const [placements, total, completed, passed] = await Promise.all([
        tx.trainingPlacement.findMany({ where, include: progressInclude,
          orderBy: [{ startsOn: 'asc' }, { id: 'asc' }], skip, take: size }),
        tx.trainingPlacement.count({ where }),
        tx.trainingPlacement.count({ where: { batchId, enrollment: { completedOn: { not: null } } } }),
        tx.trainingPlacement.count({ where: { batchId, enrollment: { result: 'PASSED' } } }),
      ]);
      const items = (await placementProgressPage(tx, placements, new Map([[batch.id, batch]]))).map(({ batchId: _batch, ...item }) => item);
      return { items, total, page, limit: size, batch: { completed, passed } };
    };
    return transaction ? read(transaction) : this.txs.db.$transaction(read, { timeout: 20000 });
  }

  async *activePortfolio(tx: Tx, actor: Actor, batch: Prisma.TrainingBatchWhereInput) {
    const scope = await this.access.where(tx, actor);
    const where = { activeSlot: 1, batch: { AND: [scope, batch] } };
    const take = 100;
    let after: string | undefined;
    for (;;) {
      const placements = await tx.trainingPlacement.findMany({ where, include: progressInclude,
        orderBy: [{ batchId: 'asc' }, { startsOn: 'asc' }, { id: 'asc' }], take,
        ...(after ? { cursor: { id: after }, skip: 1 } : {}),
      });
      if (!placements.length) return;
      const ids = [...new Set(placements.map(row => row.batchId))];
      const batches = await tx.trainingBatch.findMany({ where: { id: { in: ids } } });
      yield await placementProgressPage(tx, placements, new Map(batches.map(row => [row.id, row])));
      if (placements.length < take) return;
      after = placements[placements.length - 1].id;
    }
  }

  finish(actor: Actor, batchId: string, placementId: string, input: unknown) {
    const body = object(input, ['date', 'result', 'reason']);
    const date = dateOnly(body.date, 'completion date'), result = choice(body.result, ['PASSED', 'FAILED'], 'completion result');
    const reason = nullableText(body.reason, 'completion decision reason', 2000) ?? null;
    return this.txs.write(async tx => {
      await this.access.scheduleLock(tx);
      const placement = await this.access.placement(tx, batchId, placementId);
      const placements = await tx.trainingPlacement.findMany({ where: { enrollmentId: placement.enrollmentId } });
      await this.access.lockBatches(tx, placements.map(row => row.batchId));
      const batch = await this.access.batch(tx, actor, batchId, p.complete);
      const enrollment = await tx.trainingEnrollment.findUniqueOrThrow({ where: { id: placement.enrollmentId },
        select: { endsOn: true, completedOn: true } });
      if (enrollment.completedOn || !placement.activeSlot || !['ACTIVE', 'COMPLETED'].includes(batch.status))
        throw new ConflictException('Choose a current enrollment in an active or completed batch.');
      const end = await enrollmentEnd(tx, placement.enrollmentId, enrollment.endsOn);
      if (date < placement.startsOn || date > trainingDay(new Date(), batch.timezone)) bad('actual completion date');
      const metrics = [];
      for (const row of placements) {
        const owner = await tx.trainingBatch.findUniqueOrThrow({ where: { id: row.batchId } });
        metrics.push({ placementId: row.id,
          ...await this.metrics(tx, owner, row.id, row.startsOn, row.endsOn ?? new Date(Math.min(+date, +end))) });
      }
      const checks = metrics.flatMap(row => row.unmet);
      if (date < end) checks.push('ENROLLMENT_PERIOD');
      if (result === 'PASSED' && checks.length) {
        await this.access.batch(tx, actor, batchId, p.override);
        requiredText(reason, 'eligibility override reason', 2000);
      }
      if (result === 'FAILED') requiredText(reason, 'completion result reason', 2000);
      if (await tx.trainingAttendance.count({ where: { placementId, day: { gt: date } } }) ||
          await tx.trainingEvaluation.count({ where: { placementId, evaluatedOn: { gt: date } } }))
        throw new ConflictException('The completion date precedes recorded evidence.');
      const certificateEligible = result === 'PASSED' && batch.certificateAvailable;
      await tx.trainingEnrollment.update({ where: { id: placement.enrollmentId },
        data: { completedOn: date, result, certificateEligible } });
      await tx.trainingPlacement.update({ where: { id: placementId }, data: { activeSlot: null,
        endsOn: new Date(Math.min(+date, +end)) } });
      await trainingHistory(tx, actor, batchId, 'ENROLLMENT_COMPLETED', json({ enrollmentId: placement.enrollmentId,
        placementId, date, result, certificateEligible, checks, reason, overridden: result === 'PASSED' && !!checks.length }));
      await tx.auditLog.create({ data: { module: 'execution', entityType: 'TrainingCompletionEvidence',
        entityId: placement.enrollmentId, actorUserId: actor.sub, action: 'CREATE', newValues: json({ metrics }) } });
      return { id: placement.enrollmentId, completedOn: date, result, certificateEligible };
    });
  }

  private async metrics(tx: Tx, batch: TrainingBatch, placementId: string, start: Date, end: Date) {
    const [attendance, topics, covered, activities, assessments, evaluations] = await Promise.all([
      attendanceStats(tx, batch, placementId, start, end),
      tx.trainingTopic.count({ where: { batchId: batch.id } }),
      tx.trainingTopic.count({ where: { batchId: batch.id, coveredAt: { not: null } } }),
      tx.trainingActivity.findMany({ where: { batchId: batch.id, OR: [{ dueOn: null }, { dueOn: { gte: start, lte: end } }] },
        select: { required: true, submissions: { where: { placementId, status: 'COMPLETED' }, select: { id: true } } } }),
      tx.trainingAssessment.findMany({ where: { batchId: batch.id }, select: { id: true, required: true, maximum: true } }),
      tx.trainingEvaluation.findMany({ where: { placementId }, select: { assessmentId: true, marks: true } }),
    ]);
    return calculateProgress(batch, attendance, topics, covered, activities.map(row => ({
      required: row.required, completed: row.submissions.length > 0,
    })), assessments, evaluations);
  }
}
