import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { UserScopeService } from '../../users/services/user-scope.service';
import { buildTaskVisibilityWhere, resolveActorTaskContext } from '../utils/task-visibility.util';
import { getKolkataDateString, parseKolkataDateToUtc } from '../utils/task-time.util';
import { TaskPriority, TaskStatus, TaskTimerStatus } from '../../../generated/prisma/enums';
import { Prisma } from '../../../generated/prisma/client';
import { QueryTaskDashboardDto } from '../dto/query-task-dashboard.dto';

@Injectable()
export class TaskOrganizationDashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UserScopeService,
  ) {}

  /**
   * 3. Organization Dashboard (GET /api/tasks/dashboard/organization)
   * System-wide metrics for Super Admin; user-type ceiling and assigned scope for Admin.
   */
  async getOrganizationDashboard(
    actorUserId: string,
    actorUserType: string,
    query: QueryTaskDashboardDto,
  ) {
    if (actorUserType === 'CLIENT') {
      throw new ForbiddenException('Client accounts cannot access organization dashboards.');
    }
    if (actorUserType === 'EMPLOYEE') {
      throw new ForbiddenException('Organization dashboard requires Administrative privileges.');
    }

    const actorContext = await resolveActorTaskContext(
      this.prisma,
      this.usersService,
      actorUserId,
      actorUserType,
      'reports.view',
    );

    const visibilityWhere = buildTaskVisibilityWhere(actorContext);
    const filterAnd: Prisma.TaskWhereInput[] = [visibilityWhere];

    if (query.departmentId) {
      filterAnd.push({ departmentId: query.departmentId });
    }

    const orgWhere: Prisma.TaskWhereInput = { AND: filterAnd };

    // 1. Status and Priority breakdowns
    const statusGroups = await this.prisma.task.groupBy({
      by: ['status'],
      where: orgWhere,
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

    const priorityGroups = await this.prisma.task.groupBy({
      by: ['priority'],
      where: orgWhere,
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

    // 2. Department-wise breakdown
    const departmentGroups = await this.prisma.task.groupBy({
      by: ['departmentId'],
      where: orgWhere,
      _count: { id: true },
    });

    const departmentIds = departmentGroups.map((g) => g.departmentId);
    const departments = await this.prisma.department.findMany({
      where: { id: { in: departmentIds } },
      select: { id: true, code: true, name: true },
    });
    const deptMap = new Map(departments.map((d) => [d.id, d]));

    const deptCompletedGroups = await this.prisma.task.groupBy({
      by: ['departmentId'],
      where: { AND: [...filterAnd, { status: TaskStatus.COMPLETED }] },
      _count: { id: true },
    });
    const deptCompletedMap = new Map(deptCompletedGroups.map((g) => [g.departmentId, g._count.id]));

    const departmentDistribution = departmentGroups.map((g) => {
      const dept = deptMap.get(g.departmentId);
      const total = g._count.id;
      const completed = deptCompletedMap.get(g.departmentId) || 0;
      const completionPercentage = total > 0 ? Number(((completed / total) * 100).toFixed(2)) : 0;
      return {
        departmentId: g.departmentId,
        departmentCode: dept?.code || '',
        departmentName: dept?.name || 'Unknown',
        totalTasks: total,
        completedTasks: completed,
        completionPercentage,
      };
    });

    // 3. Organization SLA and review queues
    const now = new Date();
    const todayKolkata = getKolkataDateString(now);
    const todayStartUtc = parseKolkataDateToUtc(todayKolkata);
    const todayEndUtc = new Date(todayStartUtc.getTime() + 24 * 60 * 60 * 1000 - 1);

    const overdueTasks = await this.prisma.task.count({
      where: {
        AND: [
          ...filterAnd,
          { dueDate: { lt: todayStartUtc } },
          { status: { notIn: [TaskStatus.COMPLETED, TaskStatus.CANCELLED] } },
        ],
      },
    });

    const dueTodayTasks = await this.prisma.task.count({
      where: {
        AND: [
          ...filterAnd,
          { dueDate: { gte: todayStartUtc, lte: todayEndUtc } },
          { status: { notIn: [TaskStatus.COMPLETED, TaskStatus.CANCELLED] } },
        ],
      },
    });

    const awaitingReviewCount = statusCounts[TaskStatus.IN_REVIEW];

    // 4. Completed task throughput trends over last 30 days (distinct tasks from status history)
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const recentCompletions = await this.prisma.taskStatusHistory.findMany({
      where: {
        newStatus: TaskStatus.COMPLETED,
        createdAt: { gte: thirtyDaysAgo },
        task: orgWhere,
      },
      select: { taskId: true, createdAt: true },
      distinct: ['taskId'],
    });

    // 5. Total Tracked Time Telemetry
    const timeAggregation = await this.prisma.taskTimeEntry.aggregate({
      where: {
        isSuperseded: false,
        task: orgWhere,
      },
      _sum: { durationSeconds: true },
      _count: { id: true },
    });

    const pauseAggregation = await this.prisma.taskTimePause.aggregate({
      where: {
        task: orgWhere,
      },
      _sum: { pauseDurationSeconds: true },
    });

    const totalWorkingSeconds = timeAggregation._sum.durationSeconds || 0;
    const totalPausedSeconds = pauseAggregation._sum.pauseDurationSeconds || 0;

    // 6. Live Active Timers
    const liveTimersCount = await this.prisma.taskTimeEntry.count({
      where: {
        status: TaskTimerStatus.RUNNING,
        endedAt: null,
        task: orgWhere,
      },
    });

    return {
      success: true,
      message: 'Organization dashboard retrieved successfully.',
      data: {
        totalTasks,
        statusCounts,
        priorityCounts,
        departmentDistribution,
        slaMetrics: {
          overdueTasks,
          dueTodayTasks,
          awaitingReviewCount,
        },
        trends: {
          completionsLast30Days: recentCompletions.length,
        },
        timeTelemetry: {
          totalWorkingSeconds,
          totalWorkingHours: Number((totalWorkingSeconds / 3600).toFixed(2)),
          totalPausedSeconds,
          totalPausedHours: Number((totalPausedSeconds / 3600).toFixed(2)),
          liveTimersCount,
        },
      },
    };
  }
}
