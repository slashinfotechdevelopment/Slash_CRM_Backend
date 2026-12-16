import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, TrainingBatch, TrainingRule } from '../../../generated/prisma/client';
import { userLabel } from '../../clients/services/client-access.service';
import { workInstant } from '../../projects/repositories/work-intervals.repository';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { bad, checkVersion, choice, dateOnly, idText, integer, nullableText, object, pageNumbers, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { batchOpen, TrainingAccessService, trainingHistory } from './training-access.service';
import { trainerIds } from './training-batches.service';
import { assertSessionConflict } from '../repositories/training-conflicts.repository';
import { addDays, dayMs, isoDay, localInstant, localTime, trainingDay } from '../utils/training-dates.util';
import { trainingPermissions as p } from '../constants/training-permissions.constants';

const statuses = ['SCHEDULED', 'COMPLETED', 'CANCELLED'] as const;
const include = { trainers: { include: { employee: { select: userLabel } } },
  topic: { select: { id: true, title: true } } } satisfies Prisma.TrainingSessionInclude;

@Injectable()
export class TrainingScheduleService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: TrainingAccessService) {}

  list(actor: Actor, batchId: string, input: unknown) {
    const body = object(input, ['from', 'to', 'page', 'limit', 'status']);
    const { page, size, skip } = pageNumbers(body.page, body.limit);
    const from = body.from ? dateOnly(body.from, 'first session date') : undefined;
    const to = body.to ? dateOnly(body.to, 'last session date') : undefined;
    if (from && to && to < from) bad('session date range');
    const status = body.status ? choice(body.status, statuses, 'session status') : undefined;
    return this.txs.db.$transaction(async tx => {
      const batch = await this.access.batch(tx, actor, batchId);
      const where = { batchId, localDay: { gte: from, lte: to }, status };
      const [items, total, rules] = await Promise.all([
        tx.trainingSession.findMany({ where, include, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }], skip, take: size }),
        tx.trainingSession.count({ where }),
        tx.trainingRule.findMany({ where: { batchId }, orderBy: { createdAt: 'desc' }, take: 100 }),
      ]);
      return { items, rules, total, page, limit: size, timezone: batch.timezone };
    });
  }

  session(actor: Actor, batchId: string, input: unknown, id?: string) {
    const body = object(input, ['title', 'startsAt', 'endsAt', 'localDate', 'startTime', 'endTime', 'location', 'trainerIds', 'topicId', 'version', 'reason']);
    const title = requiredText(body.title, 'session title', 180);
    const staff = trainerIds(body.trainerIds, 1);
    const location = nullableText(body.location, 'session location or meeting reference', 500) ?? null;
    const topicId = body.topicId ? idText(body.topicId) : null;
    const reason = id ? requiredText(body.reason, 'rescheduling reason', 2000) : null;
    return this.txs.write(async tx => {
      await this.access.scheduleLock(tx);
      const batch = await this.access.batch(tx, actor, batchId, p.schedule, true);
      batchOpen(batch);
      await this.validateStaff(tx, batch, staff);
      await this.topic(tx, batch, topicId);
      const localDate = body.localDate ? dateOnly(body.localDate, 'session date') : null;
      if (localDate && (body.startsAt !== undefined || body.endsAt !== undefined)) bad('one session time format');
      const startsAt = localDate ? localInstant(localDate, localTime(body.startTime), batch.timezone) : workInstant(body.startsAt);
      const endsAt = localDate ? localInstant(localDate, localTime(body.endTime), batch.timezone) : workInstant(body.endsAt);
      const localDay = this.interval(batch, startsAt, endsAt);
      const prior = id ? await this.row(tx, batchId, id) : null;
      if (prior) {
        this.mutable(prior, body.version);
        if (prior.topicId !== topicId) {
          const where = { sessionId: prior.id, topicId: { not: null } };
          if (await tx.task.count({ where }) || await tx.workLog.count({ where }))
            throw new ConflictException('The session topic is linked to centralized work history.');
        }
      }
      await assertSessionConflict(tx, batch, staff, startsAt, endsAt, id);
      const data = { title, startsAt, endsAt, localDay, location, topicId };
      const trainers = { create: staff.map(employeeId => ({ employeeId })) };
      if (prior) await tx.trainingSessionTrainer.deleteMany({ where: { sessionId: prior.id } });
      const result = prior
        ? await tx.trainingSession.update({ where: { id: prior.id }, data: { ...data, version: { increment: 1 }, trainers }, include })
        : await tx.trainingSession.create({ data: { ...data, batchId, trainers }, include });
      await trainingHistory(tx, actor, batchId, prior ? 'SESSION_RESCHEDULED' : 'SESSION_CREATED', {
        sessionId: result.id, reason, before: prior ? this.audit(prior) : null, after: this.audit(result),
      });
      return result;
    });
  }

  status(actor: Actor, batchId: string, id: string, input: unknown) {
    const body = object(input, ['status', 'version', 'reason']);
    const status = choice(body.status, ['COMPLETED', 'CANCELLED'], 'session status');
    const reason = requiredText(body.reason, 'session decision reason', 2000);
    return this.txs.write(async tx => {
      await this.access.scheduleLock(tx);
      const batch = await this.access.batch(tx, actor, batchId, p.schedule, true);
      batchOpen(batch);
      const prior = await this.row(tx, batchId, id);
      this.mutable(prior, body.version);
      if (status === 'COMPLETED' && prior.endsAt > new Date())
        throw new ConflictException('Only ended sessions can be completed.');
      const saved = await tx.trainingSession.update({ where: { id }, data: { status, version: { increment: 1 } }, include });
      await trainingHistory(tx, actor, batchId, 'SESSION_' + status, { sessionId: id, reason });
      return saved;
    });
  }

  rule(actor: Actor, batchId: string, input: unknown) {
    const body = object(input, ['title', 'weekdays', 'startTime', 'endTime', 'startsOn', 'endsOn', 'location', 'trainerIds', 'topicId']);
    const { weekdays } = body;
    if (!Array.isArray(weekdays) || !weekdays.length || weekdays.length > 7) bad('weekdays');
    const days = [...new Set(weekdays.map(value => integer(value, 'weekday', 0, 6)))].sort();
    const startsOn = dateOnly(body.startsOn, 'schedule start'), endsOn = dateOnly(body.endsOn, 'schedule end');
    const startTime = localTime(body.startTime), endTime = localTime(body.endTime);
    if (endsOn < startsOn || +endsOn - +startsOn > 365 * dayMs || endTime <= startTime) bad('recurrence range and time');
    const staff = trainerIds(body.trainerIds, 1), topicId = body.topicId ? idText(body.topicId) : null;
    const title = requiredText(body.title, 'schedule title', 180), location = nullableText(body.location, 'meeting reference', 500) ?? null;
    return this.txs.write(async tx => {
      await this.access.scheduleLock(tx);
      const batch = await this.access.batch(tx, actor, batchId, p.schedule, true);
      batchOpen(batch);
      if (startsOn < batch.plannedStart || endsOn > batch.plannedEnd) bad('schedule within the batch period');
      await this.validateStaff(tx, batch, staff);
      await this.topic(tx, batch, topicId);
      const rule = await tx.trainingRule.create({ data: { batchId, title, weekdays: days, startTime, endTime,
        startsOn, endsOn, timezone: batch.timezone, location, trainerIds: staff, topicId } });
      const count = await this.generate(tx, batch, rule);
      if (!count) bad('recurrence with at least one occurrence');
      await trainingHistory(tx, actor, batchId, 'SCHEDULE_CREATED', { ruleId: rule.id, generated: count });
      return { rule, generated: count };
    });
  }

  ruleAction(actor: Actor, batchId: string, id: string, input: unknown) {
    const body = object(input, ['action', 'reason']);
    const action = choice(body.action, ['GENERATE', 'RETIRE'], 'schedule action');
    return this.txs.write(async tx => {
      await this.access.scheduleLock(tx);
      const batch = await this.access.batch(tx, actor, batchId, p.schedule, true);
      batchOpen(batch);
      const rule = await tx.trainingRule.findUnique({ where: { id_batchId: { id, batchId } } });
      if (!rule || !rule.active) throw new NotFoundException('Active recurring schedule is unavailable.');
      if (action === 'RETIRE') {
        const reason = requiredText(body.reason, 'retirement reason', 2000);
        await tx.trainingRule.update({ where: { id }, data: { active: false } });
        await trainingHistory(tx, actor, batchId, 'SCHEDULE_RETIRED', { ruleId: id, reason });
        return { generated: 0 };
      }
      const generated = await this.generate(tx, batch, rule);
      if (generated) await trainingHistory(tx, actor, batchId, 'SESSIONS_GENERATED', { ruleId: id, generated });
      return { generated };
    });
  }

  private async generate(tx: Tx, batch: TrainingBatch, rule: TrainingRule) {
    const days = rule.weekdays as number[], staff = rule.trainerIds as string[];
    const prior = await tx.trainingSession.findMany({ where: { ruleId: rule.id }, select: { occurrenceOn: true } });
    const exists = new Set(prior.flatMap(row => row.occurrenceOn ? [isoDay(row.occurrenceOn)] : []));
    let generated = 0;
    for (let day = rule.startsOn; day <= rule.endsOn; day = addDays(day, 1)) {
      if (!days.includes(day.getUTCDay()) || exists.has(isoDay(day))) continue;
      if (!generated) await this.validateStaff(tx, batch, staff);
      const startsAt = localInstant(day, rule.startTime, rule.timezone), endsAt = localInstant(day, rule.endTime, rule.timezone);
      this.interval(batch, startsAt, endsAt);
      await assertSessionConflict(tx, batch, staff, startsAt, endsAt);
      await tx.trainingSession.create({ data: { batchId: batch.id, ruleId: rule.id, occurrenceOn: day,
        title: rule.title, localDay: day, startsAt, endsAt, location: rule.location, topicId: rule.topicId,
        trainers: { create: staff.map(employeeId => ({ employeeId })) } } });
      generated++;
    }
    return generated;
  }

  private interval(batch: TrainingBatch, start: Date, end: Date) {
    const day = trainingDay(start, batch.timezone), endDay = trainingDay(new Date(+end - 1), batch.timezone);
    if (end <= start || +day !== +endDay || day < batch.plannedStart || day > batch.plannedEnd)
      bad('same-day session within the batch period');
    return day;
  }

  private async validateStaff(tx: Tx, batch: TrainingBatch, staff: string[]) {
    for (const id of staff) await this.access.employee(tx, batch.departmentId, id);
    const count = await tx.trainingTrainer.count({ where: { batchId: batch.id, activeSlot: 1, employeeId: { in: staff } } });
    if (count !== staff.length) bad('trainers or mentors allocated to this batch');
  }

  private async topic(tx: Tx, batch: TrainingBatch, topicId: string | null) {
    if (topicId && (batch.kind !== 'COURSE' ||
      !await tx.trainingTopic.findUnique({ where: { id_batchId: { id: topicId, batchId: batch.id } } }))) bad('batch topic');
  }

  private async row(tx: Tx, batchId: string, id: string) {
    const row = await tx.trainingSession.findUnique({ where: { id_batchId: { id, batchId } }, include });
    if (!row) throw new NotFoundException('Batch session is unavailable.');
    return row;
  }

  private mutable(row: { status: string; version: number }, version: unknown) {
    checkVersion(version, row.version);
    if (row.status !== 'SCHEDULED') throw new ConflictException('Completed and cancelled sessions preserve their evidence.');
  }

  private audit(row: Awaited<ReturnType<TrainingScheduleService['row']>>) {
    return { title: row.title, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(),
      location: row.location, topicId: row.topicId, trainers: row.trainers.map(entry => entry.employeeId) };
  }
}
