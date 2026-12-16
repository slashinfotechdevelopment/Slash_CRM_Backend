import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { TrainingBatch, TrainingEnrollment } from '../../../generated/prisma/client';
import { executionAudit } from '../../projects/repositories/execution-audit.repository';
import { D } from '../../quotations/utils/quotation-calculation.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { bad, choice, dateOnly, integer, object, optionalBool, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { TrainingAccessService } from './training-access.service';
import { amount, json } from './training-commercial.service';
import { enrollmentEnd } from '../repositories/training-conflicts.repository';
import { addDays, dayMs, trainingDay } from '../utils/training-dates.util';
import { trainingPermissions as p } from '../constants/training-permissions.constants';
import { enrollmentAttendance } from './training-progress.service';

export function periodBoundary(enrollment: Pick<TrainingEnrollment, 'startsOn' | 'stipendFrequency'>, day: Date) {
  const start = enrollment.startsOn;
  if (day < start) return bad('stipend period after enrollment starts');
  switch (enrollment.stipendFrequency) {
    case 'WEEKLY':
      if ((+day - +start) % (7 * dayMs) !== 0) return bad('weekly stipend period start');
      return addDays(day, 7);
    case 'MONTHLY': {
      const anchor = start.getUTCDate();
      const boundary = (offset: number) => {
        const year = day.getUTCFullYear(), month = day.getUTCMonth() + offset;
        const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
        return new Date(Date.UTC(year, month, Math.min(anchor, last)));
      };
      if (+day !== +boundary(0)) return bad('monthly stipend period start');
      return boundary(1);
    }
    case 'ONE_TIME':
      if (+day !== +start) return bad('one-time stipend period start');
      return null;
    default:
      return bad('stipend frequency');
  }
}

@Injectable()
export class TrainingStipendsService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: TrainingAccessService) {}

  read(actor: Actor, batchId: string, placementId: string) {
    return this.txs.db.$transaction(async tx => {
      const { enrollment, end } = await this.load(tx, actor, batchId, placementId);
      const [items, policies] = await Promise.all([
        tx.trainingStipend.findMany({ where: { enrollmentId: enrollment.id }, include: { adjustments: { orderBy: { createdAt: 'asc' } } },
          orderBy: { periodStart: 'desc' } }),
        tx.trainingStipendPolicy.findMany({ where: { enrollmentId: enrollment.id }, orderBy: [{ startsOn: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }] }),
      ]);
      return { amount: enrollment.stipendAmount, currency: enrollment.currency, frequency: enrollment.stipendFrequency,
        conditions: enrollment.stipendConditions, startsOn: enrollment.startsOn, endsOn: end,
        items: items.map(row => ({ ...row, payable: row.status === 'VOID' ? '0.00' :
          row.adjustments.reduce((sum, adjustment) => sum.plus(adjustment.amount), row.amount).toFixed(2) })), policies };
    });
  }

  policy(actor: Actor, batchId: string, placementId: string, input: unknown) {
    const body = object(input, ['startsOn', 'eligible', 'minimumAttendance', 'conditions', 'reason']);
    if (body.eligible === undefined) bad('eligibility decision');
    const startsOn = dateOnly(body.startsOn, 'eligibility policy start'), eligible = optionalBool(body.eligible);
    const minimumAttendance = integer(body.minimumAttendance ?? 0, 'minimum attendance', 0, 100);
    const conditions = requiredText(body.conditions, 'eligibility conditions', 12000);
    const reason = requiredText(body.reason, 'eligibility decision reason', 2000);
    return this.txs.write(async tx => {
      const { enrollment, end } = await this.load(tx, actor, batchId, placementId, true);
      periodBoundary(enrollment, startsOn);
      if (startsOn > end) bad('eligibility date within enrollment');
      if (await tx.trainingStipend.count({ where: { enrollmentId: enrollment.id, periodStart: { gte: startsOn },
        status: { not: 'VOID' } } })) throw new ConflictException('Resolve the existing obligations before changing period eligibility.');
      const row = await tx.trainingStipendPolicy.create({ data: { enrollmentId: enrollment.id, startsOn, eligible,
        minimumAttendance, conditions, reason, approvedById: actor.sub } });
      await executionAudit(tx, actor, 'TrainingStipendPolicy', enrollment.id, 'CREATE', { policyId: row.id });
      return row;
    });
  }

  calculate(actor: Actor, batchId: string, placementId: string, input: unknown) {
    const body = object(input, ['periodStart']);
    const periodStart = dateOnly(body.periodStart, 'stipend period start');
    return this.txs.write(async tx => {
      const { batch, enrollment, end } = await this.load(tx, actor, batchId, placementId, true);
      const where = { enrollmentId_periodStart: { enrollmentId: enrollment.id, periodStart } };
      const prior = await tx.trainingStipend.findUnique({ where });
      if (prior && prior.status !== 'VOID') return prior;
      const period = await this.eligible(tx, enrollment, batch, end, periodStart);
      const values = { periodEnd: period.periodEnd, currency: enrollment.currency, amount: enrollment.stipendAmount!,
        status: 'CALCULATED' as const, policyId: period.policy.id };
      if (prior?.policyId === period.policy.id) throw new ConflictException('Record a new eligibility decision for this voided period.');
      const row = prior ? await tx.trainingStipend.update({ where: { id: prior.id }, data: {
        ...values, decisionReason: null, approvedById: null,
      } }) : await tx.trainingStipend.create({ data: { enrollmentId: enrollment.id, periodStart, ...values } });
      await executionAudit(tx, actor, 'TrainingStipend', enrollment.id, 'CREATE', json({ stipendId: row.id,
        policyId: period.policy.id, attendance: period.attendance, previousVoid: prior ? {
          policyId: prior.policyId, reason: prior.decisionReason, decidedBy: prior.approvedById,
        } : null }));
      return row;
    });
  }

  action(actor: Actor, batchId: string, placementId: string, stipendId: string, input: unknown) {
    const body = object(input, ['action', 'reason', 'amount']);
    const action = choice(body.action, ['APPROVE', 'VOID', 'ADJUST'], 'stipend decision');
    const reason = requiredText(body.reason, 'decision reason', 2000);
    return this.txs.write(async tx => {
      const { batch, enrollment, end } = await this.load(tx, actor, batchId, placementId, true);
      const row = await tx.trainingStipend.findFirst({ where: { id: stipendId, enrollmentId: enrollment.id },
        include: { adjustments: true } });
      if (!row) throw new NotFoundException('Stipend obligation is unavailable.');
      if (action === 'ADJUST') {
        if (row.status !== 'APPROVED') throw new ConflictException('An adjustment requires an approved obligation.');
        const raw = requiredText(body.amount, 'signed adjustment', 18, /^-?\d+(?:\.\d{1,2})?$/);
        const value = amount(raw.replace(/^-/, '')).times(raw.startsWith('-') ? -1 : 1);
        const total = row.adjustments.reduce((sum, change) => sum.plus(change.amount), row.amount).plus(value);
        if (value.isZero() || total.lt(0) || total.gt(D('999999999999.99'))) bad('nonzero adjustment and valid resulting obligation');
        const change = await tx.trainingStipendAdjustment.create({ data: { stipendId, amount: value, reason, approvedById: actor.sub } });
        await executionAudit(tx, actor, 'TrainingStipend', enrollment.id, 'UPDATE', { stipendId, adjustmentId: change.id });
        return change;
      }
      if (row.status !== 'CALCULATED') throw new ConflictException('Only calculated obligations can be approved or voided.');
      if (action === 'APPROVE') {
        const current = await this.eligible(tx, enrollment, batch, end, row.periodStart);
        if (current.policy.id !== row.policyId || +current.periodEnd !== +row.periodEnd)
          throw new ConflictException('The calculated stipend requires reconciliation.');
      }
      const saved = await tx.trainingStipend.update({ where: { id: stipendId }, data: {
        status: action === 'APPROVE' ? 'APPROVED' : 'VOID', decisionReason: reason, approvedById: actor.sub } });
      await executionAudit(tx, actor, 'TrainingStipend', enrollment.id, 'UPDATE', { stipendId, action, reason });
      return saved;
    });
  }

  private async eligible(tx: Tx, enrollment: TrainingEnrollment, batch: TrainingBatch, end: Date, periodStart: Date) {
    const next = periodBoundary(enrollment, periodStart);
    const last = next ? addDays(next, -1) : end;
    if (periodStart > end || !enrollment.completedOn && (!next || last > end))
      throw new ConflictException('Complete the enrollment before calculating its final partial or one-time period.');
    const periodEnd = last < end ? last : end;
    if (periodEnd >= trainingDay(new Date(), batch.timezone)) bad('fully elapsed stipend period');
    const policy = await tx.trainingStipendPolicy.findFirst({ where: { enrollmentId: enrollment.id,
      startsOn: { lte: periodStart } }, orderBy: [{ startsOn: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }] });
    if (!policy?.eligible) throw new ConflictException('This period has no approved stipend eligibility.');
    const attendance = await enrollmentAttendance(tx, enrollment.id, end, periodStart, periodEnd);
    if ((attendance.percent ?? 0) < policy.minimumAttendance)
      throw new ConflictException('Attendance is below the approved stipend threshold.');
    return { policy, attendance, periodEnd };
  }

  private async load(tx: Tx, actor: Actor, batchId: string, placementId: string, write = false) {
    if (write) {
      await this.access.scheduleLock(tx);
      const target = await this.access.placement(tx, batchId, placementId);
      const placements = await tx.trainingPlacement.findMany({ where: { enrollmentId: target.enrollmentId }, select: { batchId: true } });
      await this.access.lockBatches(tx, placements.map(row => row.batchId));
    }
    const batch = await this.access.batch(tx, actor, batchId, p.stipend_view);
    if (write) await this.access.batch(tx, actor, batchId, p.stipend_manage);
    const placement = await this.access.placement(tx, batchId, placementId);
    const enrollment = await tx.trainingEnrollment.findUniqueOrThrow({ where: { id: placement.enrollmentId } });
    if (batch.kind !== 'INTERNSHIP' || enrollment.financialType !== 'STIPEND_BASED')
      throw new NotFoundException('Stipend-based enrollment is unavailable.');
    if (!placement.activeSlot && !enrollment.completedOn)
      throw new ConflictException('Use the current placement to access this agreement.');
    if (enrollment.completedOn && await tx.trainingPlacement.findFirst({ where: { enrollmentId: enrollment.id,
      startsOn: { gt: placement.startsOn } }, select: { id: true } }))
      throw new ConflictException('Use the final placement to access this agreement.');
    const end = await enrollmentEnd(tx, enrollment.id, enrollment.endsOn);
    return { batch, enrollment, end: enrollment.completedOn && enrollment.completedOn < end ? enrollment.completedOn : end };
  }
}
