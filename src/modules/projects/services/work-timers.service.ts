import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import type { WorkLog } from '../../../generated/prisma/client';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { checkVersion, choice, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { executionAudit } from '../repositories/execution-audit.repository';
import { executionPermissions as p } from '../constants/execution-permissions.constants';
import { lockEmployee, WorkContextService } from './work-context.service';
import { businessWorkDay, contextFields, runningAvailable, seconds, workInstant } from '../repositories/work-intervals.repository';

import { verifyTrainingMatch } from '../../training/services/training-work-context.service';

export function workRecord({ costSnapshot: _cost, runningEmployeeId: _running, operationKey: _key, ...row }: WorkLog) {
  return row;
}

@Injectable()
export class WorkTimersService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly scope: WorkContextService) {}

  start(actor: Actor, input: unknown) {
    const body = object(input, [...contextFields, 'operationKey']);
    const operationKey = requiredText(body.operationKey, 'operation key', 64, /^[A-Za-z0-9_-]{16,64}$/);
    const description = requiredText(body.description, 'work description', 2000);
    return this.txs.write(async tx => {
      await lockEmployee(tx, actor.sub);
      await this.scope.where(tx, actor, p.workWrite);
      const previous = await tx.workLog.findUnique({ where: { employeeId_operationKey: { employeeId: actor.sub, operationKey } } });
      if (previous) {
        verifyTrainingMatch(body, previous);
        await this.scope.row(tx, actor, previous.id, p.workWrite);
        if (previous.description !== description || (body.taskId ?? null) !== previous.taskId ||
            body.projectId !== undefined && body.projectId !== previous.projectId ||
            body.milestoneId !== undefined && body.milestoneId !== previous.milestoneId ||
            body.workType !== undefined && body.workType !== previous.workType || previous.timerState === 'NONE')
          throw new ConflictException('The operation key was already used for different work.');
        return workRecord(previous);
      }
      const context = await this.scope.destination(tx, actor, body);
      const now = new Date();
      await runningAvailable(tx, actor.sub, now);
      const row = await tx.workLog.create({ data: { ...context, description, operationKey, workDate: businessWorkDay(now),
        timerState: 'RUNNING', runningEmployeeId: actor.sub, intervals: { create: { startedAt: now } } } });
      await executionAudit(tx, actor, 'WorkTimer', row.id, 'CREATE', { status: 'RUNNING', taskId: row.taskId, projectId: row.projectId });
      return workRecord(row);
    });
  }

  change(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['version', 'action']);
    const action = choice(body.action, ['PAUSE', 'RESUME', 'STOP'], 'timer action');
    const target = { PAUSE: 'PAUSED', RESUME: 'RUNNING', STOP: 'STOPPED' } as const;
    return this.txs.write(async tx => {
      await lockEmployee(tx, actor.sub);
      const row = await this.scope.row(tx, actor, id, p.workWrite);
      if (row.employeeId !== actor.sub) throw new ForbiddenException('Only the timer owner may operate it.');
      if (row.timerState === target[action] && body.version === row.version - 1) return workRecord(row);
      checkVersion(body.version, row.version);
      const current = row.timerState;
      const allowed = action === 'RESUME' ? current === 'PAUSED' :
        action === 'STOP' ? ['RUNNING', 'PAUSED'].includes(current) : current === 'RUNNING';
      if (row.status !== 'DRAFT' || !allowed) throw new ConflictException('The timer cannot perform this action.');
      let total = row.recordedSeconds;
      if (action === 'RESUME') {
        await this.scope.destination(tx, actor, row);
        const now = new Date();
        await runningAvailable(tx, actor.sub, now);
        await tx.workInterval.create({ data: { workLogId: id, startedAt: now } });
      } else if (current === 'RUNNING') {
        const interval = row.intervals.at(-1);
        if (!interval || interval.endedAt) throw new ConflictException('The timer interval requires reconciliation.');
        const end = await this.workingEnd(tx, row.taskId, interval.startedAt, new Date());
        total += seconds(interval.startedAt, end);
        await tx.workInterval.update({ where: { id: interval.id }, data: { endedAt: end } });
      }
      const saved = await tx.workLog.update({ where: { id }, data: { timerState: target[action],
        runningEmployeeId: action === 'RESUME' ? actor.sub : null, recordedSeconds: total, version: { increment: 1 } } });
      await executionAudit(tx, actor, 'WorkTimer', id, 'UPDATE', { action, status: saved.timerState, recordedSeconds: total });
      return workRecord(saved);
    });
  }

  private async workingEnd(tx: Tx, taskId: string | null, start: Date, requested: Date) {
    if (!taskId) return requested;
    const [task, status] = await Promise.all([
      tx.task.findUnique({ where: { id: taskId }, select: { deletedAt: true } }),
      tx.taskStatusHistory.findFirst({ where: { taskId, createdAt: { gte: start, lte: requested },
        newStatus: { in: ['ON_HOLD', 'IN_REVIEW', 'COMPLETED', 'CANCELLED'] } },
        select: { createdAt: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
    ]);
    const dates = [task?.deletedAt, status?.createdAt].filter((at): at is Date => !!at && at >= start && at < requested);
    return dates.length ? new Date(Math.min(...dates.map(at => at.getTime()))) : requested;
  }

  reconcile(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['version', 'endedAt', 'reason']);
    const reason = requiredText(body.reason, 'reconciliation reason', 500);
    return this.txs.write(async tx => {
      const first = await this.scope.row(tx, actor, id, p.workReview);
      await lockEmployee(tx, first.employeeId);
      const row = await this.scope.row(tx, actor, id, p.workReview);
      checkVersion(body.version, row.version);
      if (row.employeeId === actor.sub) throw new ForbiddenException('Timer reconciliation requires an independent reviewer.');
      if (!['RUNNING', 'PAUSED'].includes(row.timerState) || row.status !== 'DRAFT')
        throw new ConflictException('Only an active timer can be reconciled.');
      const now = new Date(), open = row.intervals.find(interval => interval.endedAt === null);
      const end = body.endedAt === undefined ? null : workInstant(body.endedAt);
      if ((row.timerState === 'RUNNING' && (!open || !end || end < open.startedAt || end > now)) ||
          (row.timerState === 'PAUSED' && (open || end))) {
        throw new ConflictException('Provide the supported work end instant for the open interval.');
      }
      let recordedSeconds = row.recordedSeconds;
      if (open && end) {
        recordedSeconds += seconds(open.startedAt, end);
        await tx.workInterval.update({ where: { id: open.id }, data: { endedAt: end } });
      }
      const saved = await tx.workLog.update({ where: { id }, data: { recordedSeconds, timerState: 'STOPPED',
        runningEmployeeId: null, reviewReason: reason, version: { increment: 1 } } });
      await executionAudit(tx, actor, 'WorkTimer', id, 'UPDATE', {
        action: 'RECONCILE', reason, recordedSeconds, confirmedEnd: end?.toISOString() ?? null,
      });
      return workRecord(saved);
    });
  }

  active(actor: Actor) {
    return this.txs.db.$transaction(async tx => {
      const where = await this.scope.where(tx, actor);
      const rows = await tx.workLog.findMany({ where: { ...where, employeeId: actor.sub, timerState: { in: ['RUNNING', 'PAUSED'] } },
        include: { intervals: { where: { endedAt: null }, select: { startedAt: true } } }, take: 25, orderBy: { updatedAt: 'desc' } });
      return rows.map(row => ({ ...workRecord(row), runningSince: row.intervals[0]?.startedAt ?? null }));
    });
  }
}
