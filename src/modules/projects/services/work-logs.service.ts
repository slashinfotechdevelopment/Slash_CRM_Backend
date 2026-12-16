import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { permitWorkCorrection } from '../../billing/repositories/billing-work-correction.repository';
import type { Prisma } from '../../../generated/prisma/client';
import { userLabel } from '../../clients/services/client-access.service';
import { D } from '../../quotations/utils/quotation-calculation.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { checkVersion, choice, dateOnly, idText, nullableText, object, pageNumbers, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { executionAudit } from '../repositories/execution-audit.repository';
import { executionPermissions as p } from '../constants/execution-permissions.constants';
import { lockEmployee, WorkContextService } from './work-context.service';
import { availableInterval, businessWorkDay, contextFields, manualInterval, maxWorkSeconds } from '../repositories/work-intervals.repository';
import { trainingFields, trainingIds, workTypes } from '../../training/services/training-work-context.service';
import { workRecord } from './work-timers.service';

@Injectable()
export class WorkLogsService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly scope: WorkContextService) {}

  list(actor: Actor, input: unknown, reviewing = false) {
    const body = object(input, ['page', 'limit', 'projectId', 'milestoneId', ...trainingIds, 'taskId', 'employeeId', 'departmentId', 'from', 'to', 'workType', 'status']);
    const { page, size, skip } = pageNumbers(body.page, body.limit);
    const id = (key: string) => body[key] == null ? undefined : idText(body[key]);
    const day = (key: string) => body[key] === undefined ? undefined : dateOnly(body[key], key);
    const where: Prisma.WorkLogWhereInput = { projectId: id('projectId'), milestoneId: id('milestoneId'),
      ...Object.fromEntries(trainingIds.map(key => [key, id(key)])), taskId: id('taskId'), employeeId: id('employeeId'),
      departmentId: id('departmentId'), workDate: { gte: day('from'), lte: day('to') },
      workType: body.workType === undefined ? undefined : choice(body.workType, workTypes, 'work type'),
      status: reviewing ? 'SUBMITTED' : body.status === undefined ? undefined :
        choice(body.status, ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED'] as const, 'status') };
    return this.txs.db.$transaction(async tx => {
      if (where.taskId) await this.scope.requireTask(tx, actor, String(where.taskId));
      const filter = { AND: [await this.scope.where(tx, actor, reviewing ? p.workReview : p.workView), where] };
      const [rows, total, summary] = await Promise.all([
        tx.workLog.findMany({ where: filter, include: { employee: { select: userLabel },
          trainingBatch: { select: { id: true, name: true, code: true, kind: true } },
          project: { select: { id: true, name: true, number: true } }, correction: { select: { status: true } },
          intervals: { orderBy: { startedAt: 'asc' }, take: 100 } },
          orderBy: [{ workDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }], take: size, skip }),
        tx.workLog.count({ where: filter }),
        tx.workLog.groupBy({ by: ['status'], where: { AND: [filter, { NOT: { correction: { is: { status: 'APPROVED' } } } }] },
          _sum: { recordedSeconds: true }, _count: true }),
      ]);
      return { items: rows.map(row => ({ ...workRecord(row), employee: row.employee, project: row.project, trainingBatch: row.trainingBatch,
        intervals: row.intervals, superseded: row.correction?.status === 'APPROVED' })), total, page, limit: size, summary };
    });
  }

  create(actor: Actor, input: unknown) {
    const body = object(input, [...contextFields, 'startedAt', 'endedAt', 'durationSeconds']);
    const interval = manualInterval(body), description = requiredText(body.description, 'description', 2000);
    return this.txs.write(async tx => {
      await lockEmployee(tx, actor.sub);
      await this.scope.where(tx, actor, p.workWrite);
      const destination = await this.scope.destination(tx, actor, body);
      await availableInterval(tx, actor.sub, interval.startedAt, interval.endedAt);
      const row = await tx.workLog.create({ data: { ...destination, description,
        workDate: businessWorkDay(interval.startedAt), recordedSeconds: interval.duration,
        intervals: { create: { startedAt: interval.startedAt, endedAt: interval.endedAt } } } });
      await executionAudit(tx, actor, 'WorkLog', row.id, 'CREATE', { recordedSeconds: row.recordedSeconds, taskId: row.taskId, projectId: row.projectId });
      return workRecord(row);
    });
  }

  edit(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['version', 'description', 'startedAt', 'endedAt', 'durationSeconds']);
    const description = requiredText(body.description, 'description', 2000);
    return this.txs.write(async tx => {
      await lockEmployee(tx, actor.sub);
      const row = await this.scope.row(tx, actor, id, p.workWrite);
      this.owner(actor, row.employeeId);
      checkVersion(body.version, row.version);
      if (!['DRAFT', 'REJECTED'].includes(row.status) || ['RUNNING', 'PAUSED'].includes(row.timerState))
        throw new ConflictException('Only draft or rejected stopped Work Logs may be edited.');
      const hasTime = ['startedAt', 'endedAt', 'durationSeconds'].some(key => body[key] !== undefined);
      let workDate = row.workDate, recordedSeconds = row.recordedSeconds;
      if (hasTime) {
        if (row.timerState !== 'NONE') throw new ConflictException('Recorded timer intervals remain part of the original evidence.');
        const time = manualInterval(body);
        await availableInterval(tx, actor.sub, time.startedAt, time.endedAt, [row.id, ...(row.correctionOfId ? [row.correctionOfId] : [])]);
        await tx.workInterval.deleteMany({ where: { workLogId: id } });
        await tx.workInterval.create({ data: { workLogId: id, startedAt: time.startedAt, endedAt: time.endedAt } });
        workDate = businessWorkDay(time.startedAt);
        recordedSeconds = time.duration;
      }
      const saved = await tx.workLog.update({ where: { id }, data: { description, workDate, recordedSeconds,
        status: 'DRAFT', version: { increment: 1 } } });
      await executionAudit(tx, actor, 'WorkLog', id, 'UPDATE', { action: 'EDIT', previousSeconds: row.recordedSeconds, recordedSeconds });
      return workRecord(saved);
    });
  }

  submit(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['version', 'note']);
    const note = nullableText(body.note, 'submission explanation', 500);
    return this.txs.write(async tx => {
      await lockEmployee(tx, actor.sub);
      const row = await this.scope.row(tx, actor, id, p.workWrite);
      this.owner(actor, row.employeeId);
      checkVersion(body.version, row.version);
      if (!['DRAFT', 'REJECTED'].includes(row.status) || ['RUNNING', 'PAUSED'].includes(row.timerState) || row.recordedSeconds < 1)
        throw new ConflictException('Stop the timer and record work before submission.');
      if (row.recordedSeconds > maxWorkSeconds && !note)
        throw new ConflictException('Explain this work duration for independent review.');
      const saved = await tx.workLog.update({ where: { id }, data: { status: 'SUBMITTED', reviewedById: null,
        reviewedAt: null, reviewReason: note ?? null, version: { increment: 1 } } });
      await executionAudit(tx, actor, 'WorkLog', id, 'UPDATE', { action: 'SUBMIT', note: note ?? null, recordedSeconds: row.recordedSeconds });
      return workRecord(saved);
    });
  }

  review(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['version', 'status', 'reason']);
    const status = choice(body.status, ['APPROVED', 'REJECTED'], 'review status'), reason = nullableText(body.reason, 'review reason', 500);
    return this.txs.write(async tx => {
      const prior = await this.scope.row(tx, actor, id, p.workReview);
      await lockEmployee(tx, prior.employeeId);
      const row = await this.scope.row(tx, actor, id, p.workReview);
      checkVersion(body.version, row.version);
      if (row.status !== 'SUBMITTED') throw new ConflictException('Only submitted Work Logs can be reviewed.');
      if (row.employeeId === actor.sub) throw new ForbiddenException('Work Logs require independent review.');
      if (row.correctionOfId && await tx.auditLog.findFirst({ where: {
        module: 'execution', entityType: 'WorkLog', entityId: id, action: 'CREATE', actorUserId: actor.sub,
      }, select: { id: true } })) throw new ForbiddenException('An independent reviewer must review the historical correction.');
      if ((status === 'REJECTED' || row.recordedSeconds > maxWorkSeconds) && !reason)
        throw new ConflictException('This decision requires a reason.');
      if (status === 'APPROVED') {
        for (const interval of row.intervals) {
          if (!interval.endedAt) throw new ConflictException('A work interval is still running.');
          await availableInterval(tx, row.employeeId, interval.startedAt, interval.endedAt, [row.id, ...(row.correctionOfId ? [row.correctionOfId] : [])]);
        }
      }
      const cost = status === 'APPROVED' ? await this.cost(tx, row) : undefined;
      const saved = await tx.workLog.update({ where: { id }, data: { status, reviewReason: reason ?? null,
        reviewedAt: new Date(), reviewedById: actor.sub, costSnapshot: cost, version: { increment: 1 } } });
      await executionAudit(tx, actor, 'WorkLog', id, 'UPDATE', { action: status, reason: reason ?? null, correctionOfId: row.correctionOfId });
      return workRecord(saved);
    });
  }

  correction(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['version', 'startedAt', 'endedAt', 'durationSeconds', 'reason']);
    const interval = manualInterval(body), reason = requiredText(body.reason, 'correction reason', 500);
    return this.txs.write(async tx => {
      const prior = await this.scope.row(tx, actor, id, p.workReview);
      await lockEmployee(tx, prior.employeeId);
      const row = await this.scope.row(tx, actor, id, p.workReview);
      checkVersion(body.version, row.version);
      if (row.status !== 'APPROVED' || await tx.workLog.findUnique({ where: { correctionOfId: id } }))
        throw new ConflictException('Only an effective approved Work Log can receive a historical correction.');
      await permitWorkCorrection(tx, id);
      await availableInterval(tx, row.employeeId, interval.startedAt, interval.endedAt, [id]);
      const saved = await tx.workLog.create({ data: { employeeId: row.employeeId, departmentId: row.departmentId,
        workType: row.workType, projectId: row.projectId, milestoneId: row.milestoneId, taskId: row.taskId, ...trainingFields(row),
        description: row.description, status: 'SUBMITTED', reviewReason: reason, correctionOfId: id,
        workDate: businessWorkDay(interval.startedAt), recordedSeconds: interval.duration,
        intervals: { create: { startedAt: interval.startedAt, endedAt: interval.endedAt } } } });
      await executionAudit(tx, actor, 'WorkLog', saved.id, 'CREATE', { action: 'CORRECTION', correctionOfId: id, reason });
      return workRecord(saved);
    });
  }

  private owner(actor: Actor, employeeId: string) {
    if (actor.sub !== employeeId) throw new ForbiddenException('Only the Work Log owner may edit or submit it.');
  }

  private async cost(tx: Tx, row: { employeeId: string; workDate: Date; recordedSeconds: number; projectId: string | null }) {
    const rate = await tx.employeeCostRate.findFirst({ where: { employeeId: row.employeeId, effectiveOn: { lte: row.workDate } },
      orderBy: { effectiveOn: 'desc' } });
    if (!rate) return { state: 'MISSING_RATE' } satisfies Prisma.InputJsonObject;
    const project = row.projectId && await tx.project.findUnique({ where: { id: row.projectId }, select: { currency: true } });
    if (project && project.currency !== rate.currency)
      return { state: 'CURRENCY_MISMATCH', rateId: rate.id, currency: rate.currency } satisfies Prisma.InputJsonObject;
    return { state: 'COSTED', rateId: rate.id, currency: rate.currency, hourlyRate: rate.amount.toFixed(2),
      effectiveOn: rate.effectiveOn.toISOString().slice(0, 10), amount: D(rate.amount).mul(row.recordedSeconds).div(3600).toFixed(2) };
  }
}
