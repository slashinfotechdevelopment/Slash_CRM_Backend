import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { TaskTimerStatusService } from '../services/task-timer-status.service';
import { buildTaskVisibilityWhere, TaskActorContext } from '../utils/task-visibility.util';
import { calculateDurationSeconds, getKolkataDateString, IST_OFFSET_MS, parseKolkataDateToUtc, splitIntervalByKolkataMidnight } from '../utils/task-time.util';
import { DataScope, TaskStatus } from '../../../generated/prisma/enums';
import { QueryTaskDashboardDto } from '../dto/query-task-dashboard.dto';

@Injectable()
export class TaskPersonalDashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tasksTimerService: TaskTimerStatusService,
  ) {}

  // ===========================================================================
  // DASHBOARD APIS
  // ===========================================================================

  /**
   * 1. Employee Dashboard (GET /api/tasks/dashboard/my)
   * Strictly personal authorized data. Never exposes peer metrics or hours.
   */
  async getEmployeeDashboard(
    actorUserId: string,
    actorUserType: string,
    _query: QueryTaskDashboardDto,
  ) {
    if (actorUserType === 'CLIENT') {
      throw new ForbiddenException('Client accounts cannot access internal task dashboards.');
    }

    const actorContext: TaskActorContext = {
      userId: actorUserId,
      userType: actorUserType,
      departmentIds: [],
      subordinateUserIds: [],
      effectiveDataScope: DataScope.OWN,
    };

    const visibilityWhere = buildTaskVisibilityWhere(actorContext);

    // 1. Status breakdown across all 7 approved statuses
    const statusGroups = await this.prisma.task.groupBy({
      by: ['status'],
      where: visibilityWhere,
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

    // 2. Assignment metrics (Deduplication: a task created by & assigned to actor is counted once)
    const totalTasks = Object.values(statusCounts).reduce((a, b) => a + b, 0);
    const assignedTasks = await this.prisma.task.count({
      where: {
        assigneeId: actorUserId,
        deletedAt: null,
      },
    });
    const ownUnassignedDrafts = await this.prisma.task.count({
      where: {
        createdById: actorUserId,
        assigneeId: null,
        deletedAt: null,
      },
    });

    // 3. Deadline tracking in Asia/Kolkata
    const now = new Date();
    const todayKolkata = getKolkataDateString(now);
    const todayStartUtc = parseKolkataDateToUtc(todayKolkata);
    const todayEndUtc = new Date(todayStartUtc.getTime() + 24 * 60 * 60 * 1000 - 1);

    const overdueTasks = await this.prisma.task.count({
      where: {
        AND: [
          visibilityWhere,
          { dueDate: { lt: todayStartUtc } },
          { status: { notIn: [TaskStatus.COMPLETED, TaskStatus.CANCELLED] } },
        ],
      },
    });

    const dueTodayTasks = await this.prisma.task.count({
      where: {
        AND: [
          visibilityWhere,
          { dueDate: { gte: todayStartUtc, lte: todayEndUtc } },
          { status: { notIn: [TaskStatus.COMPLETED, TaskStatus.CANCELLED] } },
        ],
      },
    });

    const upcomingTasks = await this.prisma.task.count({
      where: {
        AND: [
          visibilityWhere,
          { dueDate: { gt: todayEndUtc } },
          { status: { notIn: [TaskStatus.COMPLETED, TaskStatus.CANCELLED] } },
        ],
      },
    });

    // 4. Timer Telemetry (Live active timer, today's tracked work and pause durations)
    const activeTimerResult = await this.tasksTimerService.getActiveTimer(
      actorUserId,
      actorUserType,
    );

    // Sum durations for today using Asia/Kolkata midnight split
    const todayStartUtcReal = new Date(todayStartUtc.getTime() - IST_OFFSET_MS);
    const todayEndUtcReal = new Date(todayStartUtcReal.getTime() + 24 * 60 * 60 * 1000);

    const todayEntries = await this.prisma.taskTimeEntry.findMany({
      where: {
        userId: actorUserId,
        isSuperseded: false,
        startedAt: { lt: todayEndUtcReal },
        OR: [{ endedAt: { gte: todayStartUtcReal } }, { endedAt: null }],
      },
      select: {
        startedAt: true,
        endedAt: true,
        durationSeconds: true,
        status: true,
      },
    });

    let todayWorkingSeconds = 0;
    for (const entry of todayEntries) {
      const isFinalized = entry.endedAt != null;
      const effectiveEnd = entry.endedAt || now;
      let segments = splitIntervalByKolkataMidnight(entry.startedAt, effectiveEnd);

      if (segments.length === 0) {
        const dStr = getKolkataDateString(entry.startedAt);
        const dSec = isFinalized
          ? entry.durationSeconds
          : calculateDurationSeconds(entry.startedAt, now);
        segments = [{ date: dStr, durationSeconds: dSec }];
      } else if (isFinalized && entry.durationSeconds > 0) {
        const totalSec = segments.reduce((s, seg) => s + seg.durationSeconds, 0);
        if (totalSec > 0) {
          let allocated = 0;
          for (let i = 0; i < segments.length - 1; i++) {
            const scaled = Math.round(
              (segments[i].durationSeconds / totalSec) * entry.durationSeconds,
            );
            segments[i].durationSeconds = scaled;
            allocated += scaled;
          }
          segments[segments.length - 1].durationSeconds = entry.durationSeconds - allocated;
        }
      }

      for (const seg of segments) {
        if (seg.date === todayKolkata) {
          todayWorkingSeconds += seg.durationSeconds;
        }
      }
    }

    const todayPauses = await this.prisma.taskTimePause.findMany({
      where: {
        userId: actorUserId,
        pausedAt: { lt: todayEndUtcReal },
        OR: [{ resumedAt: { gte: todayStartUtcReal } }, { resumedAt: null }],
      },
      select: {
        pausedAt: true,
        resumedAt: true,
        pauseDurationSeconds: true,
      },
    });

    let todayPausedSeconds = 0;
    for (const pause of todayPauses) {
      const isFinalized = pause.resumedAt != null;
      const effectiveEnd = pause.resumedAt || now;
      let segments = splitIntervalByKolkataMidnight(pause.pausedAt, effectiveEnd);

      if (segments.length === 0) {
        const dStr = getKolkataDateString(pause.pausedAt);
        const dSec = isFinalized
          ? pause.pauseDurationSeconds
          : calculateDurationSeconds(pause.pausedAt, now);
        segments = [{ date: dStr, durationSeconds: dSec }];
      } else if (isFinalized && pause.pauseDurationSeconds > 0) {
        const totalSec = segments.reduce((s, seg) => s + seg.durationSeconds, 0);
        if (totalSec > 0) {
          let allocated = 0;
          for (let i = 0; i < segments.length - 1; i++) {
            const scaled = Math.round(
              (segments[i].durationSeconds / totalSec) * pause.pauseDurationSeconds,
            );
            segments[i].durationSeconds = scaled;
            allocated += scaled;
          }
          segments[segments.length - 1].durationSeconds = pause.pauseDurationSeconds - allocated;
        }
      }

      for (const seg of segments) {
        if (seg.date === todayKolkata) {
          todayPausedSeconds += seg.durationSeconds;
        }
      }
    }

    // 5. Recent task activities (last 5)
    const recentActivity = await this.prisma.taskActivityLog.findMany({
      where: {
        task: visibilityWhere,
      },
      include: {
        task: { select: { id: true, taskCode: true, title: true } },
        actor: { select: { id: true, userCode: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });

    // 6. Recent reviews & pending feedback (last 5)
    const recentReviews = await this.prisma.taskReview.findMany({
      where: {
        OR: [
          { submitterId: actorUserId },
          { task: { assigneeId: actorUserId } },
        ],
      },
      include: {
        task: { select: { id: true, taskCode: true, title: true, status: true } },
        reviewer: { select: { id: true, userCode: true, name: true } },
        submitter: { select: { id: true, userCode: true, name: true } },
      },
      orderBy: { submittedAt: 'desc' },
      take: 5,
    });

    return {
      success: true,
      message: 'Employee dashboard retrieved successfully.',
      data: {
        totalTasks,
        assignedTasks,
        ownUnassignedDrafts,
        statusCounts,
        deadlines: {
          overdueTasks,
          dueTodayTasks,
          upcomingTasks,
        },
        timerTelemetry: {
          activeTimer: activeTimerResult,
          todayWorkingSeconds,
          todayWorkingHours: Number((todayWorkingSeconds / 3600).toFixed(2)),
          todayPausedSeconds,
          todayPausedHours: Number((todayPausedSeconds / 3600).toFixed(2)),
        },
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
        recentReviews: recentReviews.map((r) => ({
          id: r.id,
          taskId: r.taskId,
          taskCode: r.task.taskCode,
          taskTitle: r.task.title,
          roundNumber: r.roundNumber,
          outcome: r.outcome,
          feedback: r.feedback,
          submittedAt: r.submittedAt,
          reviewedAt: r.reviewedAt,
          reviewer: r.reviewer ? { id: r.reviewer.id, name: r.reviewer.name } : null,
          submitter: { id: r.submitter.id, name: r.submitter.name },
        })),
      },
    };
  }
}
