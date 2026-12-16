import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { UserScopeService } from '../../users/services/user-scope.service';
import { buildTaskVisibilityWhere, resolveActorTaskContext } from '../utils/task-visibility.util';
import { getKolkataDateString, parseKolkataDateToUtc } from '../utils/task-time.util';
import { DataScope, TaskPriority, TaskReviewOutcome, TaskStatus } from '../../../generated/prisma/enums';
import { Prisma } from '../../../generated/prisma/client';
import { QueryTaskSummaryReportDto } from '../dto/query-task-summary-report.dto';
import { QueryReviewSummaryReportDto } from '../dto/query-review-summary-report.dto';
import { TaskCompletionMetricsService } from './task-completion-metrics.service';

@Injectable()
export class TaskOutcomeReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UserScopeService,
    private readonly completionMetrics: TaskCompletionMetricsService,
  ) {}

  // ===========================================================================
  // REPORTING APIS
  // ===========================================================================

  /**
   * 4. Task Summary Report (GET /api/tasks/reports/summary)
   */
  async getTaskSummaryReport(
    actorUserId: string,
    actorUserType: string,
    query: QueryTaskSummaryReportDto,
  ) {
    if (actorUserType === 'CLIENT') {
      throw new ForbiddenException('Client accounts cannot access task reports.');
    }

    const actorContext = await resolveActorTaskContext(
      this.prisma,
      this.usersService,
      actorUserId,
      actorUserType,
      'reports.view',
    );

    if (
      query.departmentId &&
      actorContext.effectiveDataScope === DataScope.DEPARTMENT &&
      !actorContext.departmentIds.includes(query.departmentId)
    ) {
      throw new ForbiddenException('Access denied to specified department.');
    }

    if (
      query.assigneeId &&
      actorContext.effectiveDataScope === DataScope.OWN &&
      query.assigneeId !== actorUserId
    ) {
      throw new ForbiddenException('You can only view summary reports for your own tasks.');
    }

    const visibilityWhere = buildTaskVisibilityWhere(actorContext);
    const filterAnd: Prisma.TaskWhereInput[] = [visibilityWhere];

    if (query.departmentId) filterAnd.push({ departmentId: query.departmentId });
    if (query.assigneeId) filterAnd.push({ assigneeId: query.assigneeId });
    if (query.createdById) filterAnd.push({ createdById: query.createdById });
    if (query.status) filterAnd.push({ status: query.status });
    if (query.priority) filterAnd.push({ priority: query.priority });
    if (query.category) filterAnd.push({ category: query.category });

    const now = new Date();
    const todayKolkata = getKolkataDateString(now);
    const todayStartUtc = parseKolkataDateToUtc(todayKolkata);

    if (query.isOverdue) {
      filterAnd.push({
        dueDate: { lt: todayStartUtc },
        status: { notIn: [TaskStatus.COMPLETED, TaskStatus.CANCELLED] },
      });
    }

    // Timestamp semantics: createdAt for creation date filtering
    if (query.startDate || query.endDate) {
      filterAnd.push({
        createdAt: {
          gte: query.startDate ? parseKolkataDateToUtc(query.startDate) : undefined,
          lte: query.endDate
            ? new Date(parseKolkataDateToUtc(query.endDate).getTime() + 24 * 60 * 60 * 1000 - 1)
            : undefined,
        },
      });
    }

    const reportWhere: Prisma.TaskWhereInput = { AND: filterAnd };

    // Grouping by Status
    const statusGroups = await this.prisma.task.groupBy({
      by: ['status'],
      where: reportWhere,
      _count: { id: true },
    });

    const statusCounts: Record<TaskStatus, number> = {
      [TaskStatus.TODO]: 0,
      [TaskStatus.IN_PROGRESS]: 0,
      [TaskStatus.ON_HOLD]: 0,
      [TaskStatus.IN_REVIEW]: 0,
      [TaskStatus.REOPENED]: 0,
      [TaskStatus.COMPLETED]: 0,
      [TaskStatus.CANCELLED]: 0,
    };
    for (const group of statusGroups) {
      statusCounts[group.status] = group._count.id;
    }

    // Grouping by Priority
    const priorityGroups = await this.prisma.task.groupBy({
      by: ['priority'],
      where: reportWhere,
      _count: { id: true },
    });

    const priorityCounts: Record<TaskPriority, number> = {
      [TaskPriority.LOW]: 0,
      [TaskPriority.MEDIUM]: 0,
      [TaskPriority.HIGH]: 0,
      [TaskPriority.URGENT]: 0,
    };
    for (const group of priorityGroups) {
      priorityCounts[group.priority] = group._count.id;
    }

    const totalTasks = Object.values(statusCounts).reduce((a, b) => a + b, 0);

    // Overdue tasks count within filter (dueDate < todayStartUtc)
    const overdueTasks = await this.prisma.task.count({
      where: {
        AND: [
          ...filterAnd,
          { dueDate: { lt: todayStartUtc } },
          { status: { notIn: [TaskStatus.COMPLETED, TaskStatus.CANCELLED] } },
        ],
      },
    });

    let completedTasks = statusCounts[TaskStatus.COMPLETED];
    let pendingTasks =
      totalTasks - (statusCounts[TaskStatus.COMPLETED] + statusCounts[TaskStatus.CANCELLED]);
    let eligibleTasks = totalTasks - statusCounts[TaskStatus.CANCELLED];
    let completionPercentage =
      eligibleTasks > 0 ? Number(((completedTasks / eligibleTasks) * 100).toFixed(2)) : 0;

    if (query.startDate || query.endDate) {
      // Base task filter for completion calculation (excluding creation date restriction)
      const baseCompletionFilter: Prisma.TaskWhereInput[] = [visibilityWhere];
      if (query.departmentId) baseCompletionFilter.push({ departmentId: query.departmentId });
      if (query.assigneeId) baseCompletionFilter.push({ assigneeId: query.assigneeId });
      if (query.createdById) baseCompletionFilter.push({ createdById: query.createdById });
      if (query.priority) baseCompletionFilter.push({ priority: query.priority });
      if (query.category) baseCompletionFilter.push({ category: query.category });

      const completionMetrics = await this.completionMetrics.calculateCompletionMetrics(
        { AND: baseCompletionFilter },
        query.startDate,
        query.endDate,
      );

      completedTasks = completionMetrics.numerator;
      eligibleTasks = completionMetrics.denominator;
      completionPercentage = completionMetrics.completionPercentage;
      pendingTasks = Math.max(0, eligibleTasks - completedTasks);
    }

    return {
      success: true,
      message: 'Task summary report retrieved successfully.',
      data: {
        totalTasks,
        completedTasks,
        pendingTasks,
        overdueTasks,
        completionPercentage,
        statusCounts,
        priorityCounts,
      },
    };
  }

  /**
   * 8. Review Summary Report (GET /api/tasks/reports/reviews)
   */
  async getReviewSummaryReport(
    actorUserId: string,
    actorUserType: string,
    query: QueryReviewSummaryReportDto,
  ) {
    if (actorUserType === 'CLIENT') {
      throw new ForbiddenException('Client accounts cannot access review reports.');
    }

    const actorContext = await resolveActorTaskContext(
      this.prisma,
      this.usersService,
      actorUserId,
      actorUserType,
      'reports.view',
    );

    if (actorContext.effectiveDataScope === DataScope.OWN) {
      throw new ForbiddenException(
        'Review summary report requires departmental or administrative scope.',
      );
    }

    if (
      query.departmentId &&
      actorContext.effectiveDataScope === DataScope.DEPARTMENT &&
      !actorContext.departmentIds.includes(query.departmentId)
    ) {
      throw new ForbiddenException('Access denied to specified department.');
    }

    const visibilityWhere = buildTaskVisibilityWhere(actorContext);
    const filterAnd: Prisma.TaskReviewWhereInput[] = [{ task: visibilityWhere }];

    if (query.departmentId) {
      filterAnd.push({ task: { departmentId: query.departmentId } });
    }
    if (query.reviewerId) {
      filterAnd.push({ reviewerId: query.reviewerId });
    }
    if (query.submitterId) {
      filterAnd.push({ submitterId: query.submitterId });
    }
    if (query.outcome) {
      filterAnd.push({ outcome: query.outcome });
    }

    if (query.startDate || query.endDate) {
      filterAnd.push({
        submittedAt: {
          gte: query.startDate ? parseKolkataDateToUtc(query.startDate) : undefined,
          lte: query.endDate
            ? new Date(parseKolkataDateToUtc(query.endDate).getTime() + 24 * 60 * 60 * 1000 - 1)
            : undefined,
        },
      });
    }

    const where: Prisma.TaskReviewWhereInput = { AND: filterAnd };

    const outcomeGroups = await this.prisma.taskReview.groupBy({
      by: ['outcome'],
      where,
      _count: { id: true },
    });

    const outcomeCounts: Record<TaskReviewOutcome, number> = {
      [TaskReviewOutcome.PENDING]: 0,
      [TaskReviewOutcome.APPROVED]: 0,
      [TaskReviewOutcome.CHANGES_REQUESTED]: 0,
      [TaskReviewOutcome.REJECTED]: 0,
    };
    for (const group of outcomeGroups) {
      outcomeCounts[group.outcome] = group._count.id;
    }

    const pendingReviews = await this.prisma.taskReview.findMany({
      where: {
        AND: [...filterAnd, { outcome: TaskReviewOutcome.PENDING }],
      },
      include: {
        reviewer: { select: { id: true, name: true, userCode: true } },
      },
    });

    const reviewerPendingMap = new Map<
      string,
      { reviewerId: string; reviewerName: string; count: number }
    >();
    for (const r of pendingReviews) {
      const revId = r.reviewerId || 'UNASSIGNED';
      const revName = r.reviewer?.name || 'Unassigned Reviewer';
      if (!reviewerPendingMap.has(revId)) {
        reviewerPendingMap.set(revId, { reviewerId: revId, reviewerName: revName, count: 0 });
      }
      reviewerPendingMap.get(revId)!.count += 1;
    }

    const finalizedReviews = await this.prisma.taskReview.findMany({
      where: {
        AND: [
          ...filterAnd,
          { outcome: { not: TaskReviewOutcome.PENDING } },
          { reviewedAt: { not: null } },
        ],
      },
      select: {
        submittedAt: true,
        reviewedAt: true,
      },
    });

    let totalTurnaroundSeconds = 0;
    for (const r of finalizedReviews) {
      if (r.reviewedAt) {
        totalTurnaroundSeconds += Math.max(
          0,
          Math.floor((r.reviewedAt.getTime() - r.submittedAt.getTime()) / 1000),
        );
      }
    }

    const finalizedCount = finalizedReviews.length;
    const avgTurnaroundSeconds =
      finalizedCount > 0 ? Math.floor(totalTurnaroundSeconds / finalizedCount) : 0;
    const avgTurnaroundHours = Number((avgTurnaroundSeconds / 3600).toFixed(2));

    return {
      success: true,
      message: 'Review summary report retrieved successfully.',
      data: {
        totalReviews: Object.values(outcomeCounts).reduce((a, b) => a + b, 0),
        awaitingReviewCount: outcomeCounts[TaskReviewOutcome.PENDING],
        approvedCount: outcomeCounts[TaskReviewOutcome.APPROVED],
        changesRequestedCount: outcomeCounts[TaskReviewOutcome.CHANGES_REQUESTED],
        rejectedCount: outcomeCounts[TaskReviewOutcome.REJECTED],
        reviewerPendingCounts: Array.from(reviewerPendingMap.values()),
        turnaroundMetrics: {
          finalizedCount,
          avgTurnaroundSeconds,
          avgTurnaroundHours,
        },
      },
    };
  }
}
