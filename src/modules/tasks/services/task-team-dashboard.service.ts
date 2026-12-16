import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { UserScopeService } from '../../users/services/user-scope.service';
import { buildTaskVisibilityWhere, resolveActorTaskContext } from '../utils/task-visibility.util';
import { calculateDurationSeconds, getKolkataDateString, parseKolkataDateToUtc } from '../utils/task-time.util';
import { DataScope, TaskPriority, TaskStatus, TaskTimerStatus } from '../../../generated/prisma/enums';
import { Prisma } from '../../../generated/prisma/client';
import { QueryTaskDashboardDto } from '../dto/query-task-dashboard.dto';

@Injectable()
export class TaskTeamDashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UserScopeService,
  ) {}

  /**
   * 2. Manager / Department Dashboard (GET /api/tasks/dashboard/team)
   * Restricts aggregation strictly to authorized departments and subordinates.
   */
  async getTeamDashboard(
    actorUserId: string,
    actorUserType: string,
    query: QueryTaskDashboardDto,
  ) {
    if (actorUserType === 'CLIENT') {
      throw new ForbiddenException('Client accounts cannot access team dashboards.');
    }

    const actorContext = await resolveActorTaskContext(
      this.prisma,
      this.usersService,
      actorUserId,
      actorUserType,
      'reports.view',
    );

    if (actorContext.effectiveDataScope === DataScope.OWN) {
      throw new ForbiddenException('Team dashboard requires DEPARTMENT, ASSIGNED, or ALL scope.');
    }

    if (
      query.departmentId &&
      actorContext.effectiveDataScope === DataScope.DEPARTMENT &&
      !actorContext.departmentIds.includes(query.departmentId)
    ) {
      throw new ForbiddenException('Access denied to the specified department.');
    }

    const visibilityWhere = buildTaskVisibilityWhere(actorContext);
    const filterAnd: Prisma.TaskWhereInput[] = [visibilityWhere];

    if (query.departmentId) {
      filterAnd.push({ departmentId: query.departmentId });
    }

    const teamWhere: Prisma.TaskWhereInput = { AND: filterAnd };

    // 1. Team task status breakdown
    const statusGroups = await this.prisma.task.groupBy({
      by: ['status'],
      where: teamWhere,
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

    // 2. Team task priority breakdown
    const priorityGroups = await this.prisma.task.groupBy({
      by: ['priority'],
      where: teamWhere,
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
    const assignedTasks = await this.prisma.task.count({
      where: { AND: [...filterAnd, { assigneeId: { not: null } }] },
    });
    const unassignedTasks = totalTasks - assignedTasks;

    // 3. Deadlines & Review Pipeline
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

    const upcomingTasks = await this.prisma.task.count({
      where: {
        AND: [
          ...filterAnd,
          { dueDate: { gt: todayEndUtc } },
          { status: { notIn: [TaskStatus.COMPLETED, TaskStatus.CANCELLED] } },
        ],
      },
    });

    const tasksAwaitingReview = statusCounts[TaskStatus.IN_REVIEW];
    const tasksRequiringChanges = statusCounts[TaskStatus.REOPENED];

    // 4. Employee-wise Task Distribution
    const employeeTaskGroups = await this.prisma.task.groupBy({
      by: ['assigneeId'],
      where: { AND: [...filterAnd, { assigneeId: { not: null } }] },
      _count: { id: true },
    });

    const assigneeIds = employeeTaskGroups.map((g) => g.assigneeId).filter(Boolean) as string[];
    const employees = await this.prisma.user.findMany({
      where: { id: { in: assigneeIds } },
      select: { id: true, userCode: true, name: true, email: true },
    });
    const employeeMap = new Map(employees.map((e) => [e.id, e]));

    // Completed counts per employee
    const completedGroups = await this.prisma.task.groupBy({
      by: ['assigneeId'],
      where: {
        AND: [...filterAnd, { assigneeId: { in: assigneeIds }, status: TaskStatus.COMPLETED }],
      },
      _count: { id: true },
    });
    const completedMap = new Map(completedGroups.map((g) => [g.assigneeId, g._count.id]));

    const employeeDistribution = employeeTaskGroups.map((g) => {
      const emp = employeeMap.get(g.assigneeId!);
      const total = g._count.id;
      const completed = completedMap.get(g.assigneeId!) || 0;
      return {
        employeeId: g.assigneeId!,
        userCode: emp?.userCode || '',
        name: emp?.name || 'Unknown',
        totalTasks: total,
        completedTasks: completed,
        activeTasks: total - completed,
      };
    });

    // 5. Live active timers across team
    const liveTimers = await this.prisma.taskTimeEntry.findMany({
      where: {
        status: TaskTimerStatus.RUNNING,
        endedAt: null,
        task: teamWhere,
      },
      include: {
        user: { select: { id: true, userCode: true, name: true } },
        task: { select: { id: true, taskCode: true, title: true } },
      },
    });

    const activeTimersRoster = liveTimers.map((t) => ({
      timeEntryId: t.id,
      employeeId: t.userId,
      employeeName: t.user.name,
      employeeCode: t.user.userCode,
      taskId: t.taskId,
      taskCode: t.task.taskCode,
      taskTitle: t.task.title,
      startedAt: t.startedAt,
      elapsedSeconds: calculateDurationSeconds(t.startedAt, now),
    }));

    // 6. Recent team activity (last 10)
    const recentActivity = await this.prisma.taskActivityLog.findMany({
      where: { task: teamWhere },
      include: {
        task: { select: { id: true, taskCode: true, title: true } },
        actor: { select: { id: true, userCode: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    return {
      success: true,
      message: 'Team dashboard retrieved successfully.',
      data: {
        totalTasks,
        assignedTasks,
        unassignedTasks,
        statusCounts,
        priorityCounts,
        deadlines: {
          overdueTasks,
          dueTodayTasks,
          upcomingTasks,
        },
        reviewPipeline: {
          tasksAwaitingReview,
          tasksRequiringChanges,
        },
        employeeDistribution,
        activeTimersRoster,
        recentActivity: recentActivity.map((a) => ({
          id: a.id,
          taskId: a.taskId,
          taskCode: a.task.taskCode,
          taskTitle: a.task.title,
          action: a.action,
          performedBy: a.actor
            ? { id: a.actor.id, name: a.actor.name, userCode: a.actor.userCode }
            : null,
          metadata: a.metadata,
          createdAt: a.createdAt,
        })),
      },
    };
  }
}
