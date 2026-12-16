import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import type { Actor } from '../../settings/services/settings-store.service';
import { executionPermissions as p } from '../constants/execution-permissions.constants';
import { ProjectAccessService, terminalProjects } from './project-access.service';
import { WorkContextService } from './work-context.service';
import { TrainingAccessService } from '../../training/services/training-access.service';
import { businessWorkDay } from '../repositories/work-intervals.repository';

async function optionalScope<T>(run: Promise<T>) {
  try { return await run; }
  catch (error) { if (!(error instanceof ForbiddenException)) throw error; return null; }
}

@Injectable()
export class ProjectOverviewService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly projects: ProjectAccessService,
    private readonly work: WorkContextService, private readonly trainingAccess: TrainingAccessService) {}

  read(actor: Actor) {
    return this.txs.db.$transaction(async tx => {
      const [projectScope, reviewScope, workScope, approvals, customers, trainingScope] = await Promise.all([
        optionalScope(this.projects.rows(tx, actor)), optionalScope(this.work.where(tx, actor, p.workReview)),
        optionalScope(this.work.where(tx, actor)), optionalScope(this.projects.rows(tx, actor, p.changeView, p.changeDecide)),
        optionalScope(this.projects.rows(tx, actor, p.changeView)), optionalScope(this.trainingAccess.where(tx, actor)),
      ]);
      if (!projectScope && !reviewScope && !workScope && !approvals && !customers && !trainingScope)
        throw new ForbiddenException('Service Execution access is required.');
      const today = businessWorkDay(new Date()), then = new Date(today.getTime() + 30 * 86400000);
      const milestoneWhere: Prisma.ProjectMilestoneWhereInput = { project: projectScope ?? { OR: [] },
        plannedEnd: { gte: today, lte: then }, status: { notIn: ['COMPLETED', 'CANCELLED'] } };
      const [grouped, overdue, milestones, pendingReviews, timers, pendingApprovals, awaitingCustomer, activity, training] = await Promise.all([
        projectScope ? tx.project.groupBy({ by: ['status'], where: projectScope, _count: true }) : null,
        projectScope ? tx.project.count({ where: { AND: [projectScope, { plannedEnd: { lt: today }, status: { notIn: terminalProjects } }] } }) : null,
        projectScope ? tx.projectMilestone.findMany({ where: milestoneWhere, orderBy: [{ plannedEnd: 'asc' }, { id: 'asc' }], take: 12,
          select: { id: true, name: true, plannedEnd: true, project: { select: { id: true, name: true } } } }) : [],
        reviewScope ? tx.workLog.count({ where: { ...reviewScope, status: 'SUBMITTED', employeeId: { not: actor.sub } } }) : null,
        workScope ? tx.workLog.count({ where: { ...workScope, timerState: 'RUNNING' } }) : null,
        approvals ? tx.changeOrderRevision.count({ where: { order: { project: approvals }, current: true, status: 'PENDING_APPROVAL' } }) : null,
        customers ? tx.changeOrderRevision.count({ where: { order: { project: customers }, current: true,
          status: { in: ['ISSUED', 'SENT'] }, validUntil: { gte: today }, pdf: { state: 'READY' } } }) : null,
        projectScope ? tx.project.findMany({ where: projectScope, select: { id: true, name: true, status: true, updatedAt: true },
          take: 8, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }] }) : [],
        trainingScope ? tx.trainingBatch.groupBy({ by: ['kind', 'status'], where: trainingScope, _count: true }) : null,
      ]);
      return { counts: grouped ? { total: grouped.reduce((sum, row) => sum + row._count, 0),
        states: Object.fromEntries(grouped.map(row => [row.status, row._count])), overdue } : null,
      milestones, pendingReviews, timers, pendingApprovals, awaitingCustomer, activity, training };
    });
  }
}
