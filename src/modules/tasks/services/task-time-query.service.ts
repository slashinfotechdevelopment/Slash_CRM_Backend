import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { UserScopeService } from '../../users/services/user-scope.service';
import { DataScope, Prisma } from '../../../generated/prisma/client';
import { calculateDurationSeconds, getKolkataDateString, parseKolkataDateToUtc, splitIntervalByKolkataMidnight } from '../utils/task-time.util';
import { QueryTaskTimeEntriesDto } from '../dto/query-task-time-entries.dto';
import { QueryTaskTimeSummaryDto } from '../dto/query-task-time-summary.dto';
import { TaskTimerAccessService } from './task-timer-access.service';

@Injectable()
export class TaskTimeQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UserScopeService,
    private readonly taskTimerAccessService: TaskTimerAccessService,
  ) {}

  /**
   * Returns paginated work entries and associated pauses for a task,
   * respecting user-type ceilings and supervisory data scopes.
   */
  async getTimeEntries(
    taskId: string,
    actorUserId: string,
    actorUserType: string,
    query: QueryTaskTimeEntriesDto,
  ) {
    await this.taskTimerAccessService.verifyTaskViewAccess(taskId, actorUserId, actorUserType);

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    let targetUserId = query.userId;
    if (actorUserType === 'EMPLOYEE') {
      const scope = await this.usersService.resolveActorDataScope(
        actorUserId,
        actorUserType,
        'tasks.time.view',
      );
      if (scope === DataScope.OWN) {
        targetUserId = actorUserId;
      }
    }

    const where: Prisma.TaskTimeEntryWhereInput = {
      taskId,
      ...(targetUserId ? { userId: targetUserId } : {}),
    };

    if (query.startDate || query.endDate) {
      where.workDate = {};
      if (query.startDate) {
        where.workDate.gte = parseKolkataDateToUtc(query.startDate);
      }
      if (query.endDate) {
        where.workDate.lte = parseKolkataDateToUtc(query.endDate);
      }
    }

    const [total, entries] = await Promise.all([
      this.prisma.taskTimeEntry.count({ where }),
      this.prisma.taskTimeEntry.findMany({
        where,
        orderBy: { startedAt: 'desc' },
        skip,
        take: limit,
        include: {
          user: {
            select: {
              id: true,
              userCode: true,
              name: true,
              email: true,
            },
          },
          precedingPauses: {
            orderBy: { pausedAt: 'asc' },
          },
        },
      }),
    ]);

    const now = new Date();
    const data = entries.map((e) => {
      const isRunning = e.endedAt === null;
      const elapsedSeconds = isRunning
        ? calculateDurationSeconds(e.startedAt, now)
        : e.durationSeconds;

      return {
        id: e.id,
        taskId: e.taskId,
        userId: e.userId,
        user: e.user,
        workDate: getKolkataDateString(e.workDate),
        startedAt: e.startedAt,
        endedAt: e.endedAt,
        durationSeconds: e.durationSeconds,
        elapsedSeconds,
        status: e.status,
        deviceType: e.deviceType,
        ipAddress: e.ipAddress,
        userAgent: e.userAgent,
        isCorrection: e.isCorrection,
        pauses: e.precedingPauses.map((p) => ({
          id: p.id,
          pausedAt: p.pausedAt,
          resumedAt: p.resumedAt,
          pauseDurationSeconds: p.resumedAt
            ? p.pauseDurationSeconds
            : calculateDurationSeconds(p.pausedAt, now),
          reason: p.reason,
          customDescription: p.customDescription,
        })),
      };
    });

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Returns a task-wise working time summary with daily splits across Asia/Kolkata
   * calendar day boundaries.
   */
  async getTimeSummary(
    taskId: string,
    actorUserId: string,
    actorUserType: string,
    query: QueryTaskTimeSummaryDto,
  ) {
    const task = await this.taskTimerAccessService.verifyTaskViewAccess(taskId, actorUserId, actorUserType);

    let targetUserId = query.userId;
    if (actorUserType === 'EMPLOYEE') {
      const scope = await this.usersService.resolveActorDataScope(
        actorUserId,
        actorUserType,
        'tasks.time.view_summary',
      );
      if (scope === DataScope.OWN) {
        targetUserId = actorUserId;
      }
    }

    const where: Prisma.TaskTimeEntryWhereInput = {
      taskId,
      ...(targetUserId ? { userId: targetUserId } : {}),
    };

    if (query.startDate || query.endDate) {
      where.workDate = {};
      if (query.startDate) {
        where.workDate.gte = parseKolkataDateToUtc(query.startDate);
      }
      if (query.endDate) {
        where.workDate.lte = parseKolkataDateToUtc(query.endDate);
      }
    }

    const entries = await this.prisma.taskTimeEntry.findMany({
      where,
      orderBy: { startedAt: 'asc' },
      include: {
        precedingPauses: true,
      },
    });

    const now = new Date();
    let totalWorkingSeconds = 0;
    let totalPausedSeconds = 0;
    const dailyMap = new Map<string, { workingSeconds: number; pausedSeconds: number }>();

    for (const entry of entries) {
      const entryEnd = entry.endedAt || now;
      const segments = splitIntervalByKolkataMidnight(entry.startedAt, entryEnd);

      for (const seg of segments) {
        totalWorkingSeconds += seg.durationSeconds;
        const current = dailyMap.get(seg.date) || { workingSeconds: 0, pausedSeconds: 0 };
        current.workingSeconds += seg.durationSeconds;
        dailyMap.set(seg.date, current);
      }

      for (const pause of entry.precedingPauses) {
        const pauseEnd = pause.resumedAt || now;
        const pauseSegments = splitIntervalByKolkataMidnight(pause.pausedAt, pauseEnd);

        for (const seg of pauseSegments) {
          totalPausedSeconds += seg.durationSeconds;
          const current = dailyMap.get(seg.date) || { workingSeconds: 0, pausedSeconds: 0 };
          current.pausedSeconds += seg.durationSeconds;
          dailyMap.set(seg.date, current);
        }
      }
    }

    const dailyBreakdown = Array.from(dailyMap.entries())
      .sort(([d1], [d2]) => d1.localeCompare(d2))
      .map(([date, stats]) => ({
        date,
        workingSeconds: stats.workingSeconds,
        workingMinutes: Math.round((stats.workingSeconds / 60) * 10) / 10,
        workingHours: Math.round((stats.workingSeconds / 3600) * 100) / 100,
        pausedSeconds: stats.pausedSeconds,
        pausedMinutes: Math.round((stats.pausedSeconds / 60) * 10) / 10,
      }));

    return {
      taskId: task.id,
      taskCode: task.taskCode,
      title: task.title,
      status: task.status,
      totalWorkingSeconds,
      totalWorkingMinutes: Math.round((totalWorkingSeconds / 60) * 10) / 10,
      totalWorkingHours: Math.round((totalWorkingSeconds / 3600) * 100) / 100,
      totalPausedSeconds,
      totalPausedMinutes: Math.round((totalPausedSeconds / 60) * 10) / 10,
      dailyBreakdown,
    };
  }
}
