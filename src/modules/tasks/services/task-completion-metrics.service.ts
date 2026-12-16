import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { parseKolkataDateToUtc } from '../utils/task-time.util';
import { TaskStatus } from '../../../generated/prisma/enums';
import { Prisma } from '../../../generated/prisma/client';

@Injectable()
export class TaskCompletionMetricsService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Helper to calculate distinct completed tasks and eligible tasks for completion percentage.
   * Approved Rule:
   * - Numerator: distinct eligible tasks with a transition to COMPLETED during the requested reporting period.
   * - Denominator: eligible tasks that were active, due, or completed during the reporting period.
   * - Exclude CANCELLED tasks (strictly).
   * - A task completed multiple times after reopening must count only once in the same reporting period.
   * - Return 0 when denominator is 0.
   */
  async calculateCompletionMetrics(
    baseTaskWhere: Prisma.TaskWhereInput,
    startDateStr?: string,
    endDateStr?: string,
  ): Promise<{
    numerator: number;
    denominator: number;
    completionPercentage: number;
    eligibleTaskIds: Set<string>;
    completedTaskIds: Set<string>;
  }> {
    if (!startDateStr && !endDateStr) {
      const totalEligible =
        (await this.prisma.task.count({
          where: {
            AND: [baseTaskWhere, { status: { not: TaskStatus.CANCELLED } }],
          },
        })) || 0;
      const totalCompleted =
        (await this.prisma.task.count({
          where: {
            AND: [baseTaskWhere, { status: TaskStatus.COMPLETED }],
          },
        })) || 0;
      const completionPercentage =
        totalEligible > 0 ? Number(((totalCompleted / totalEligible) * 100).toFixed(2)) : 0;
      return {
        numerator: totalCompleted,
        denominator: totalEligible,
        completionPercentage,
        eligibleTaskIds: new Set<string>(),
        completedTaskIds: new Set<string>(),
      };
    }

    const startUtc = startDateStr
      ? parseKolkataDateToUtc(startDateStr)
      : new Date('1970-01-01T00:00:00.000Z');
    const endUtc = endDateStr
      ? new Date(parseKolkataDateToUtc(endDateStr).getTime() + 24 * 60 * 60 * 1000 - 1)
      : new Date('2099-12-31T23:59:59.999Z');

    // 1. Identify all CANCELLED task IDs up to endUtc or currently cancelled
    const cancelledHistories =
      (await this.prisma.taskStatusHistory.findMany({
        where: {
          newStatus: TaskStatus.CANCELLED,
          createdAt: { lte: endUtc },
          task: baseTaskWhere,
        },
        select: { taskId: true },
        distinct: ['taskId'],
      })) || [];
    const cancelledTaskIds = new Set<string>(cancelledHistories.map((h) => h.taskId));

    const currentlyCancelled =
      (await this.prisma.task.findMany({
        where: {
          AND: [baseTaskWhere, { status: TaskStatus.CANCELLED }],
        },
        select: { id: true },
      })) || [];
    for (const t of currentlyCancelled) {
      cancelledTaskIds.add(t.id);
    }

    // 2. Identify Numerator: distinct tasks with a transition to COMPLETED in [startUtc, endUtc]
    const completedHistories =
      (await this.prisma.taskStatusHistory.findMany({
        where: {
          newStatus: TaskStatus.COMPLETED,
          createdAt: { gte: startUtc, lte: endUtc },
          task: baseTaskWhere,
        },
        select: { taskId: true },
        distinct: ['taskId'],
      })) || [];

    const completedTaskIds = new Set<string>();
    for (const h of completedHistories) {
      if (!cancelledTaskIds.has(h.taskId)) {
        completedTaskIds.add(h.taskId);
      }
    }
    const numerator = completedTaskIds.size;

    // 3. Identify Denominator: eligible tasks active, due, or completed in [startUtc, endUtc]
    // A. Completed in period (already in completedTaskIds)
    // B. Due in period
    const dueTasks =
      (await this.prisma.task.findMany({
        where: {
          AND: [baseTaskWhere, { dueDate: { gte: startUtc, lte: endUtc } }],
        },
        select: { id: true },
      })) || [];

    // C. Created in period
    const createdInPeriodTasks =
      (await this.prisma.task.findMany({
        where: {
          AND: [baseTaskWhere, { createdAt: { gte: startUtc, lte: endUtc } }],
        },
        select: { id: true },
      })) || [];

    // D. Timer activity in period
    const activeTimeEntries =
      (await this.prisma.taskTimeEntry.findMany({
        where: {
          isSuperseded: false,
          startedAt: { lte: endUtc },
          OR: [{ endedAt: { gte: startUtc } }, { endedAt: null }],
          task: baseTaskWhere,
        },
        select: { taskId: true },
        distinct: ['taskId'],
      })) || [];

    // E. Status history in period
    const activeStatusChanges =
      (await this.prisma.taskStatusHistory.findMany({
        where: {
          createdAt: { gte: startUtc, lte: endUtc },
          task: baseTaskWhere,
        },
        select: { taskId: true },
        distinct: ['taskId'],
      })) || [];

    // F. Created before period and active going into period (not completed prior to startUtc)
    const tasksCreatedBefore =
      (await this.prisma.task.findMany({
        where: {
          AND: [baseTaskWhere, { createdAt: { lt: startUtc } }],
        },
        select: {
          id: true,
          status: true,
          statusHistory: {
            where: {
              newStatus: TaskStatus.COMPLETED,
              createdAt: { lt: startUtc },
            },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      })) || [];

    const eligibleTaskIds = new Set<string>();
    for (const id of completedTaskIds) {
      eligibleTaskIds.add(id);
    }
    for (const t of dueTasks) {
      eligibleTaskIds.add(t.id);
    }
    for (const t of createdInPeriodTasks) {
      eligibleTaskIds.add(t.id);
    }
    for (const e of activeTimeEntries) {
      eligibleTaskIds.add(e.taskId);
    }
    for (const s of activeStatusChanges) {
      eligibleTaskIds.add(s.taskId);
    }
    for (const t of tasksCreatedBefore) {
      if (!t.statusHistory || t.statusHistory.length === 0) {
        eligibleTaskIds.add(t.id);
      }
    }

    // Strictly exclude CANCELLED tasks
    for (const cid of cancelledTaskIds) {
      eligibleTaskIds.delete(cid);
    }

    const denominator = eligibleTaskIds.size;
    const completionPercentage =
      denominator > 0 ? Number(((numerator / denominator) * 100).toFixed(2)) : 0;

    return {
      numerator,
      denominator,
      completionPercentage,
      eligibleTaskIds,
      completedTaskIds,
    };
  }
}
