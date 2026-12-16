import { ConflictException, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Prisma, TrainingBatch } from '../../../generated/prisma/client';
import { CatalogAccessService, catalogPermissions } from '../../catalog/services/catalog-access.service';
import { actorHasOverridePermission, enforceOperationalPaymentRestriction } from '../../payments/guards/payment-restrictions.guard';
import { userLabel } from '../../clients/services/client-access.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { bad, checkVersion, choice, dateOnly, idText, integer, nullableText, object, optionalBool,
  pageNumbers, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { batchOpen, TrainingAccessService, trainingHistory } from './training-access.service';
import { trainingPaymentAgreement } from '../repositories/training-payment-source.repository';
import { occupiedSeats } from '../repositories/training-conflicts.repository';
import { timezone, trainingDay } from '../utils/training-dates.util';
import { trainingKinds, trainingPermissions as p } from '../constants/training-permissions.constants';
import { trainingBatchStatuses as statuses } from '../dto/training.dto';

const terminalAvailability = (batch: Pick<TrainingBatch, 'status'>) => ['COMPLETED', 'CLOSED', 'CANCELLED'].includes(batch.status);

const transitions: Record<TrainingBatch['status'], readonly TrainingBatch['status'][]> = {
  DRAFT: ['PLANNED', 'CANCELLED'], PLANNED: ['ACTIVE', 'ON_HOLD', 'CANCELLED'],
  ACTIVE: ['ON_HOLD', 'COMPLETED', 'CANCELLED'], ON_HOLD: ['PLANNED', 'ACTIVE', 'CANCELLED'],
  COMPLETED: ['CLOSED'], CLOSED: [], CANCELLED: [],
};
const batchFields = ['name', 'coordinatorId', 'individual', 'capacity', 'deliveryMode', 'location', 'timezone',
  'plannedStart', 'plannedEnd', 'durationValue', 'durationUnit', 'attendanceBasis', 'minimumAttendance',
  'minimumEvaluation', 'requireActivities', 'requireSyllabus'] as const;
export const trainerIds = (value: unknown, minimum = 0) => {
  if (!Array.isArray(value) || value.length < minimum || value.length > 30) bad('trainer or mentor selection');
  const ids = value.map(idText);
  if (new Set(ids).size !== ids.length) bad('unique trainers or mentors');
  return ids;
};

@Injectable()
export class TrainingBatchesService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: TrainingAccessService,
    private readonly catalog: CatalogAccessService) {}

  list(actor: Actor, input: unknown) {
    const body = object(input, ['kind', 'status', 'search', 'page', 'limit']);
    const { page, size, skip } = pageNumbers(body.page, body.limit);
    const kind = body.kind === undefined ? undefined : choice(body.kind, trainingKinds, 'batch type');
    const status = body.status === undefined ? undefined : choice(body.status, statuses, 'status');
    const search = nullableText(body.search, 'search', 120);
    return this.txs.db.$transaction(async tx => {
      const scope = await this.access.where(tx, actor);
      const where: Prisma.TrainingBatchWhereInput = { AND: [scope, { kind, status,
        OR: search ? [{ code: { contains: search } }, { name: { contains: search } }] : undefined }] };
      const [items, total, overview] = await Promise.all([
        tx.trainingBatch.findMany({ where, orderBy: [{ plannedStart: 'desc' }, { id: 'asc' }], skip, take: size,
          include: { _count: { select: { placements: { where: { activeSlot: 1 } } } }, coordinator: { select: userLabel } } }),
        tx.trainingBatch.count({ where }),
        tx.trainingBatch.groupBy({ by: ['status'], where: { AND: [scope, { kind }] }, _count: true }),
      ]);
      const summarized = await Promise.all(items.map(async ({ _count, ...row }) => ({ ...row, enrolled: _count.placements,
        available: terminalAvailability(row) ? 0 : row.capacity - await occupiedSeats(tx, row.id, trainingDay(new Date(), row.timezone)) })));
      return { items: summarized, total, overview, page, limit: size };
    });
  }

  detail(actor: Actor, id: string) {
    return this.txs.db.$transaction(async tx => {
      const batch = await this.access.batch(tx, actor, id);
      const [trainers, enrolled, capabilities, coordinator, occupied] = await Promise.all([
        tx.trainingTrainer.findMany({ where: { batchId: id }, include: { employee: { select: userLabel } },
          orderBy: { startedAt: 'desc' } }),
        tx.trainingPlacement.count({ where: { batchId: id, activeSlot: 1 } }),
        Promise.all(Object.entries(p).map(async ([key, code]) => [key, await this.access.can(tx, actor, id, code)] as const)),
        tx.user.findUnique({ where: { id: batch.coordinatorId }, select: userLabel }),
        occupiedSeats(tx, id, trainingDay(new Date(), batch.timezone)),
      ]);
      return { ...batch, trainers, coordinator, enrolled, available: terminalAvailability(batch) ? 0 : batch.capacity - occupied,
        capabilities: Object.fromEntries(capabilities) };
    });
  }

  save(actor: Actor, input: unknown, id?: string) {
    const body = object(input, id ? [...batchFields, 'version'] :
      [...batchFields, 'kind', 'offeringId', 'planId', 'departmentId', 'trainerIds']);
    return this.txs.write(async tx => {
      await this.access.scheduleLock(tx);
      if (id) {
        const batch = await this.access.batch(tx, actor, id, p.manage, true);
        batchOpen(batch);
        checkVersion(body.version, batch.version);
        const fields = this.fields(body, batch.kind, batch);
        await this.access.employee(tx, batch.departmentId, fields.coordinatorId);
        const [occupancy, scheduled, coverage] = await Promise.all([
          tx.trainingPlacement.count({ where: { batchId: id, activeSlot: 1 } }),
          tx.trainingSession.count({ where: { batchId: id } }),
          tx.trainingAttendance.count({ where: { batchId: id } }),
        ]);
        if (fields.capacity < occupancy) throw new ConflictException('Capacity is below the active enrollment count.');
        if ((scheduled || coverage || occupancy) && (fields.timezone !== batch.timezone ||
          fields.attendanceBasis !== batch.attendanceBasis || +fields.plannedStart !== +batch.plannedStart ||
          +fields.plannedEnd < +batch.plannedEnd))
          throw new ConflictException('After execution starts, only the planned end date can be extended.');
        const result = await tx.trainingBatch.update({ where: { id }, data: { ...fields, version: { increment: 1 } } });
        await trainingHistory(tx, actor, id, 'BATCH_UPDATED', { before: this.snapshot(batch), after: this.snapshot(result) });
        return result;
      }
      const kind = choice(body.kind, trainingKinds, 'batch type');
      const departmentId = idText(body.departmentId), offeringId = idText(body.offeringId), planId = idText(body.planId);
      const fields = this.fields(body, kind);
      await this.access.createAccess(tx, actor, departmentId, fields.coordinatorId);
      const catalogGrant = await this.catalog.resolve(tx, actor, catalogPermissions.select);
      const offering = await tx.serviceOffering.findFirst({ where: { AND: [{ id: offeringId, type: kind,
        deletedAt: null, status: 'ACTIVE' }, this.catalog.offeringWhere(catalogGrant)] } });
      const plan = await tx.offeringPlan.findFirst({ where: { id: planId, offeringId, status: 'ACTIVE', deletedAt: null } });
      if (!offering || !plan) return bad('active catalog offering and plan');
      const staff = trainerIds(body.trainerIds ?? []);
      for (const employee of staff) await this.access.employee(tx, departmentId, employee);
      const row = await tx.trainingBatch.create({ data: { ...fields, name: fields.name, kind, offeringId, planId,
        departmentId, createdById: actor.sub, code: (kind === 'COURSE' ? 'CRS-' : 'INT-') + randomBytes(8).toString('hex').toUpperCase(),
        certificateAvailable: plan.certificateAvailable ?? offering.certificateAvailable,
        catalog: { offering: { code: offering.code, title: offering.title }, plan: { code: plan.code, title: plan.title },
          financialType: plan.financialType, syllabusSource: plan.syllabusOverride ? 'PLAN' : 'OFFERING' },
      } });
      if (staff.length) await tx.trainingTrainer.createMany({ data: staff.map(employeeId => ({ batchId: row.id, employeeId })) });
      if (kind === 'COURSE') await this.copySyllabus(tx, row.id, offeringId, plan.syllabusOverride ? planId : null);
      await trainingHistory(tx, actor, row.id, 'BATCH_CREATED', { trainerIds: staff });
      return row;
    });
  }

  transition(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['status', 'reason', 'version', 'date', 'paymentOverrideReason']);
    const status = choice(body.status, statuses, 'batch status');
    const reason = requiredText(body.reason, 'transition reason', 2000);
    return this.txs.write(async tx => {
      await this.access.scheduleLock(tx);
      const row = await this.access.batch(tx, actor, id, p.manage, true);
      checkVersion(body.version, row.version);
      if (!transitions[row.status].includes(status)) throw new ConflictException('This batch transition is unavailable.');
      const today = trainingDay(new Date(), row.timezone);
      const date = body.date ? dateOnly(body.date, 'actual date') : today;
      if (date > today || (row.actualStart && date < row.actualStart)) bad('actual lifecycle date');
      if (['COMPLETED', 'CLOSED', 'CANCELLED'].includes(status) &&
        await tx.trainingSession.count({ where: { batchId: id, status: 'SCHEDULED' } }))
        throw new ConflictException('Complete or cancel outstanding sessions before ending the batch.');
      if (status === 'CLOSED' && await tx.trainingPlacement.count({ where: { batchId: id, activeSlot: 1 } }))
        throw new ConflictException('Resolve active enrollments before closing the batch.');
      if (status === 'ACTIVE') {
        const activePlacements = await tx.trainingPlacement.findMany({
          where: { batchId: id, activeSlot: 1 },
          select: { enrollmentId: true, enrollment: { select: { id: true, clientId: true, source: true,
            acceptanceId: true, acceptanceLine: true, dealRevenueId: true, financialType: true, total: true } } },
        });
        const paid = activePlacements.filter(({ enrollment }) =>
          enrollment.financialType !== 'FREE' && enrollment.financialType !== 'STIPEND_BASED');
        const hasOverridePermission = paid.length > 0 && await actorHasOverridePermission(tx, actor);
        for (const { enrollmentId, enrollment } of paid) {
          await enforceOperationalPaymentRestriction(tx, actor, {
            scope: row.kind === 'COURSE' ? 'COURSE_COMMENCEMENT' : 'INTERNSHIP_COMMENCEMENT',
            entityType: 'TrainingEnrollment',
            entityId: enrollmentId,
            ...trainingPaymentAgreement(enrollment),
            appliesOn: date,
            overrideReason: body.paymentOverrideReason,
            fallbackNetTotal: enrollment.total,
            hasOverridePermission,
          });
        }
      }
      const result = await tx.trainingBatch.update({ where: { id }, data: { status, version: { increment: 1 },
        actualStart: status === 'ACTIVE' ? row.actualStart ?? date : undefined,
        actualEnd: status === 'COMPLETED' || status === 'CANCELLED' && row.actualStart ? date : undefined } });
      await trainingHistory(tx, actor, id, 'BATCH_TRANSITION', { from: row.status, to: status, date: date.toISOString(), reason });
      return result;
    });
  }

  staff(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['trainerIds', 'reason']);
    const selected = trainerIds(body.trainerIds);
    const reason = requiredText(body.reason, 'allocation reason', 2000);
    return this.txs.write(async tx => {
      await this.access.scheduleLock(tx);
      const row = await this.access.batch(tx, actor, id, p.manage, true);
      batchOpen(row);
      for (const employee of selected) await this.access.employee(tx, row.departmentId, employee);
      const previous = await tx.trainingTrainer.findMany({ where: { batchId: id, activeSlot: 1 } });
      const removals = previous.filter(trainer => !selected.includes(trainer.employeeId));
      if (removals.length && await tx.trainingSession.count({ where: { batchId: id, status: 'SCHEDULED',
        trainers: { some: { employeeId: { in: removals.map(row => row.employeeId) } } } } }))
        throw new ConflictException('Replace the trainer on scheduled sessions before ending the assignment.');
      for (const trainer of removals) await tx.trainingTrainer.update({ where: { id: trainer.id },
        data: { activeSlot: null, endedAt: new Date() } });
      const add = selected.filter(employeeId => !previous.some(trainer => trainer.employeeId === employeeId));
      if (add.length) await tx.trainingTrainer.createMany({ data: add.map(employeeId => ({ batchId: id, employeeId })) });
      await trainingHistory(tx, actor, id, 'TRAINER_ALLOCATION', { from: previous.map(t => t.employeeId), to: selected, reason });
      return { trainerIds: selected };
    });
  }

  private fields(body: Record<string, unknown>, kind: TrainingBatch['kind'], prior?: TrainingBatch) {
    const get = (key: typeof batchFields[number]) => body[key] === undefined ? prior?.[key] : body[key];
    const day = (key: 'plannedStart' | 'plannedEnd') => body[key] === undefined && prior ? prior[key] : dateOnly(body[key], key);
    const plannedStart = day('plannedStart'), plannedEnd = day('plannedEnd');
    if (plannedEnd < plannedStart) bad('planned date range');
    const individual = optionalBool(get('individual'));
    const requireSyllabus = optionalBool(get('requireSyllabus'));
    if (requireSyllabus && kind !== 'COURSE') bad('course syllabus requirement');
    return { name: requiredText(get('name'), 'batch name', 180), coordinatorId: idText(get('coordinatorId')),
      individual, capacity: integer(get('capacity') ?? 1, 'capacity', 1, individual ? 1 : 10000),
      deliveryMode: choice(get('deliveryMode'), ['ONLINE', 'OFFLINE', 'HYBRID'], 'delivery mode'),
      location: nullableText(get('location'), 'location', 500) ?? null,
      timezone: timezone(get('timezone')), plannedStart, plannedEnd,
      durationValue: integer(get('durationValue'), 'duration', 1, 10000),
      durationUnit: choice(get('durationUnit'), ['DAY', 'WEEK', 'MONTH'], 'duration unit'),
      attendanceBasis: choice(get('attendanceBasis'), ['DAILY', 'SESSION'], 'attendance basis'),
      minimumAttendance: integer(get('minimumAttendance') ?? 0, 'minimum attendance', 0, 100),
      minimumEvaluation: integer(get('minimumEvaluation') ?? 0, 'minimum evaluation', 0, 100),
      requireActivities: optionalBool(get('requireActivities')), requireSyllabus };
  }

  private snapshot(batch: TrainingBatch): Prisma.InputJsonObject {
    return JSON.parse(JSON.stringify(Object.fromEntries(batchFields.map(key => [key, batch[key]]))));
  }

  private async copySyllabus(tx: Tx, batchId: string, courseId: string, planId: string | null) {
    const modules = await tx.courseSyllabusModule.findMany({ where: { courseId, planId, deletedAt: null },
      orderBy: { position: 'asc' }, include: { topics: { where: { deletedAt: null }, orderBy: { position: 'asc' } } } });
    const topics = modules.flatMap(module => module.topics.length ? module.topics.map(topic => ({
      moduleTitle: module.title, title: topic.title, description: topic.description,
    })) : [{ moduleTitle: module.title, title: module.title, description: module.description }]);
    if (topics.length) await tx.trainingTopic.createMany({ data: topics.map((topic, position) => ({ ...topic, batchId, position })) });
  }
}
