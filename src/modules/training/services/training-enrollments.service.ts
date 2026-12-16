import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, TrainingBatch } from '../../../generated/prisma/client';
import { hash } from '../../commercial-documents/services/issued-documents.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { actorHasOverridePermission, enforceOperationalPaymentRestriction } from '../../payments/guards/payment-restrictions.guard';
import { trainingPaymentAgreement } from '../repositories/training-payment-source.repository';
import { bad, choice, dateOnly, idText, nullableText, object, pageNumbers, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { batchOpen, TrainingAccessService, trainingHistory } from './training-access.service';
import { commercialPublic, json, TrainingCommercialService } from './training-commercial.service';
import { assertSeat, enrollmentEnd } from '../repositories/training-conflicts.repository';
import { addDays, trainingDay } from '../utils/training-dates.util';
import { trainingPermissions as p } from '../constants/training-permissions.constants';

const enrollmentSummary = { id: true, participantId: true, source: true, startsOn: true, endsOn: true,
  completedOn: true, result: true, certificateEligible: true,
  participant: { select: { id: true, name: true, email: true, phone: true } },
  changes: { where: { kind: 'EXTENSION' }, orderBy: { effectiveOn: 'desc' }, take: 1,
    select: { effectiveOn: true } },
} satisfies Prisma.TrainingEnrollmentSelect;

@Injectable()
export class TrainingEnrollmentsService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: TrainingAccessService,
    private readonly commercial: TrainingCommercialService) {}

  profiles(actor: Actor, input: unknown) {
    const body = object(input, ['search', 'page', 'limit']);
    const search = nullableText(body.search, 'participant search', 120);
    const { page, size, skip } = pageNumbers(body.page, body.limit);
    return this.txs.db.$transaction(async tx => {
      const scope = await this.profileScope(tx, actor);
      const where: Prisma.TrainingParticipantWhereInput = { AND: [
        scope,
        search ? { OR: [{ name: { contains: search } }, { email: { contains: search } }, { phone: { contains: search } }] } : {},
      ] };
      const [items, total] = await Promise.all([
        tx.trainingParticipant.findMany({ where, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: size, skip }),
        tx.trainingParticipant.count({ where }),
      ]);
      return { items, total, page, limit: size };
    });
  }

  saveProfile(actor: Actor, batchId: string, input: unknown, id?: string) {
    const body = object(input, ['name', 'email', 'phone', 'notes']);
    const data = {
      name: requiredText(body.name, 'participant name', 180),
      email: nullableText(body.email, 'participant email', 254, /^[^\s@]+@[^\s@]+\.[^\s@]+$/) ?? null,
      phone: nullableText(body.phone, 'participant phone', 40, /^[+()\d\s.-]+$/) ?? null,
      notes: nullableText(body.notes, 'participant notes', 4000) ?? null,
    };
    return this.txs.write(async tx => {
      await this.access.batch(tx, actor, batchId, p.enroll, true);
      const row = id ? await this.editProfile(tx, actor, batchId, id, data)
        : await tx.trainingParticipant.create({ data: { ...data, createdById: actor.sub } });
      await trainingHistory(tx, actor, batchId, id ? 'PARTICIPANT_UPDATED' : 'PARTICIPANT_CREATED', { participantId: row.id });
      return row;
    });
  }

  private async editProfile(tx: Tx, actor: Actor, batchId: string, id: string, data: Prisma.TrainingParticipantUpdateInput) {
    const prior = await tx.trainingParticipant.findFirst({ where: { id, OR: [{ createdById: actor.sub },
      { enrollments: { some: { placements: { some: { batchId } } } } }] } });
    if (!prior) throw new NotFoundException('Participant profile is unavailable.');
    const grant = await this.access.grant(tx, actor, p.enroll);
    const scope = await this.access.where(tx, actor, p.enroll);
    if (!grant.scopes.includes('ALL') && await tx.trainingPlacement.findFirst({ where: { participantId: id, NOT: { batch: scope } } }))
      throw new ConflictException('This shared participant profile requires access to every related batch.');
    return tx.trainingParticipant.update({ where: { id }, data });
  }

  list(actor: Actor, batchId: string, input: unknown) {
    const body = object(input, ['page', 'limit', 'participantId']);
    const { page, size, skip } = pageNumbers(body.page, body.limit);
    const participantId = body.participantId ? idText(body.participantId) : undefined;
    return this.txs.db.$transaction(async tx => {
      await this.access.batch(tx, actor, batchId);
      const where = { batchId, participantId };
      const [rows, total] = await Promise.all([
        tx.trainingPlacement.findMany({ where, include: { enrollment: { select: enrollmentSummary } },
          orderBy: [{ startsOn: 'desc' }, { id: 'asc' }], skip, take: size }),
        tx.trainingPlacement.count({ where }),
      ]);
      const items = rows.map(({ enrollment: { changes, ...enrollment }, ...row }) => ({ ...row,
        effectiveEnd: row.endsOn ?? changes[0]?.effectiveOn ?? enrollment.endsOn, enrollment }));
      return { items, total, page, limit: size };
    });
  }

  history(actor: Actor, participantId: string) {
    return this.txs.db.$transaction(async tx => {
      const scope = await this.access.where(tx, actor);
      const profile = await tx.trainingParticipant.findFirst({ where: { id: participantId, ...await this.profileScope(tx, actor) } });
      if (!profile) throw new NotFoundException('Participant profile is unavailable.');
      const placements = await tx.trainingPlacement.findMany({ where: { participantId, batch: scope },
        include: { batch: { select: { id: true, code: true, name: true, kind: true } },
          enrollment: { select: enrollmentSummary } }, orderBy: [{ startsOn: 'desc' }, { id: 'asc' }], take: 100 });
      return { profile, placements };
    });
  }

  provenance(actor: Actor, batchId: string, placementId: string) {
    return this.txs.db.$transaction(async tx => {
      await this.access.batch(tx, actor, batchId, p.commercial);
      const placement = await this.access.placement(tx, batchId, placementId);
      const [row, stipend, proposals] = await Promise.all([
        tx.trainingEnrollment.findUniqueOrThrow({ where: { id: placement.enrollmentId } }),
        this.access.can(tx, actor, batchId, p.stipend_view),
        tx.trainingEnrollmentChange.findMany({ where: { enrollmentId: placement.enrollmentId, fromBatchId: batchId,
          additionalTerms: { not: null } }, select: { id: true, kind: true, effectiveOn: true, additionalTerms: true },
          orderBy: { createdAt: 'asc' } }),
      ]);
      return { source: row.source, clientId: row.clientId, dealId: row.dealId, acceptanceId: row.acceptanceId,
        financialType: row.financialType, currency: row.currency, net: row.net, tax: row.tax, total: row.total,
        agreement: stipend ? row.agreement : commercialPublic(row.agreement), proposedAdditionalTerms: proposals };
    });
  }

  create(actor: Actor, batchId: string, input: unknown) {
    const body = object(input, ['participantId', 'operationKey', 'startsOn', 'endsOn', 'source', 'paymentOverrideReason']);
    const participantId = idText(body.participantId);
    const operationKey = requiredText(body.operationKey, 'enrollment request key', 64, /^[A-Za-z0-9_-]{16,64}$/);
    const startsOn = dateOnly(body.startsOn, 'enrollment start'), endsOn = dateOnly(body.endsOn, 'enrollment end');
    const requestHash = hash(JSON.stringify(json({ batchId, ...body })));
    return this.txs.write(async tx => {
      await this.access.scheduleLock(tx);
      const batch = await this.access.batch(tx, actor, batchId, p.enroll, true);
      const prior = await tx.trainingEnrollment.findUnique({ where: { operationKey },
        select: { id: true, createdById: true, requestHash: true } });
      if (prior) {
        if (prior.createdById !== actor.sub || prior.requestHash !== requestHash)
          throw new ConflictException('The enrollment request key was already used.');
        return { id: prior.id, replayed: true };
      }
      batchOpen(batch);
      this.dates(batch, startsOn, endsOn);
      const participant = await tx.trainingParticipant.findFirst({ where: { id: participantId, ...await this.profileScope(tx, actor) } });
      if (!participant) throw new NotFoundException('Participant profile is unavailable.');
      await assertSeat(tx, batch, participantId, startsOn, endsOn);
      const source = await this.commercial.resolve(tx, actor, batch, body.source);
      if (source.source === 'DIRECT' && source.financialType === 'STIPEND_BASED')
        await this.access.batch(tx, actor, batchId, p.stipend_manage);
      if (batch.kind === 'COURSE' && source.financialType !== 'FREE' && source.financialType !== 'STIPEND_BASED') {
        await enforceOperationalPaymentRestriction(tx, actor, {
          scope: 'COURSE_ENROLLMENT',
          entityType: 'TrainingEnrollment',
          entityId: participantId,
          ...trainingPaymentAgreement({ ...source, acceptanceId: source.acceptanceId ?? null,
            acceptanceLine: source.acceptanceLine ?? null, dealRevenueId: source.dealRevenueId ?? null }),
          overrideReason: body.paymentOverrideReason,
          arrangementType: source.financialType ?? 'FEE_BASED',
          fallbackNetTotal: source.total,
          hasOverridePermission: await actorHasOverridePermission(tx, actor),
        });
      }
      const row = await tx.trainingEnrollment.create({ data: { ...source, participantId, operationKey, requestHash,
        startsOn, endsOn, createdById: actor.sub } });
      const placement = await tx.trainingPlacement.create({ data: { enrollmentId: row.id, batchId, participantId, startsOn } });
      await trainingHistory(tx, actor, batchId, 'ENROLLMENT_CREATED', { enrollmentId: row.id, placementId: placement.id });
      return { id: row.id, placementId: placement.id };
    });
  }

  change(actor: Actor, batchId: string, placementId: string, input: unknown) {
    const body = object(input, ['kind', 'effectiveOn', 'destinationId', 'reason', 'additionalTerms']);
    const kind = choice(body.kind, ['TRANSFER', 'EXTENSION'], 'enrollment change');
    const date = dateOnly(body.effectiveOn, kind === 'TRANSFER' ? 'transfer date' : 'extended end date');
    const reason = requiredText(body.reason, 'approval reason', 2000);
    const extra = nullableText(body.additionalTerms, 'proposed additional terms', 4000) ?? null;
    const destinationId = kind === 'TRANSFER' ? idText(body.destinationId) : null;
    if (destinationId === batchId || kind === 'EXTENSION' && body.destinationId) bad('different transfer batch');
    return this.txs.write(async tx => {
      await this.access.scheduleLock(tx);
      await this.access.lockBatches(tx, destinationId ? [batchId, destinationId] : [batchId]);
      const batch = await this.access.batch(tx, actor, batchId, p.transfer);
      batchOpen(batch);
      if (extra) await this.access.batch(tx, actor, batchId, p.commercial);
      const placement = await this.access.placement(tx, batchId, placementId);
      const enrollment = await tx.trainingEnrollment.findUniqueOrThrow({ where: { id: placement.enrollmentId } });
      if (!placement.activeSlot || enrollment.completedOn) throw new ConflictException('Choose the current enrollment placement.');
      const end = await enrollmentEnd(tx, enrollment.id, enrollment.endsOn);
      if (date < trainingDay(new Date(), batch.timezone)) bad('current or future effective date');
      if (destinationId) {
        const dest = await this.access.batch(tx, actor, destinationId, p.transfer);
        batchOpen(dest);
        if (dest.kind !== batch.kind || dest.offeringId !== batch.offeringId || dest.planId !== batch.planId ||
          date <= placement.startsOn || date > end) bad('compatible destination and transfer date');
        this.dates(dest, date, end);
        if (await tx.trainingAttendance.count({ where: { placementId, day: { gte: date } } }))
          throw new ConflictException('Recorded attendance would fall outside the source placement.');
        await tx.trainingPlacement.update({ where: { id: placementId }, data: { activeSlot: null, endsOn: addDays(date, -1) } });
        await assertSeat(tx, dest, placement.participantId, date, end);
        await tx.trainingPlacement.create({ data: { batchId: dest.id, enrollmentId: enrollment.id,
          participantId: placement.participantId, startsOn: date } });
      } else {
        if (date <= end) bad('extended date after the current end');
        this.dates(batch, placement.startsOn, date);
        await assertSeat(tx, batch, placement.participantId, placement.startsOn, date, placementId);
      }
      const saved = await tx.trainingEnrollmentChange.create({ data: { enrollmentId: enrollment.id, fromBatchId: batchId,
        toBatchId: destinationId, kind, effectiveOn: date, reason, additionalTerms: extra, approvedById: actor.sub } });
      const audit = { changeId: saved.id, enrollmentId: enrollment.id, effectiveOn: date.toISOString(), reason };
      await trainingHistory(tx, actor, batchId, kind, audit);
      if (destinationId) await trainingHistory(tx, actor, destinationId, 'TRANSFER_RECEIVED', audit);
      return { id: saved.id };
    });
  }

  private async profileScope(tx: Tx, actor: Actor): Promise<Prisma.TrainingParticipantWhereInput> {
    const grant = await this.access.grant(tx, actor, p.view);
    if (grant.scopes.includes('ALL')) return {};
    return { OR: [{ createdById: actor.sub }, { enrollments: { some: {
      placements: { some: { batch: this.access.scoped(grant) } },
    } } }] };
  }

  private dates(batch: TrainingBatch, start: Date, end: Date) {
    if (end < start || start < batch.plannedStart || end > batch.plannedEnd) bad('enrollment dates within the batch period');
  }
}
