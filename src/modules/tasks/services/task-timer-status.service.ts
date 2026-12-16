import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { Prisma } from '../../../generated/prisma/client';
import { calculateDurationSeconds, getKolkataDateString, parseKolkataDateToUtc, splitIntervalByKolkataMidnight } from '../utils/task-time.util';
import { QueryMyTimeSummaryDto } from '../dto/query-my-time-summary.dto';

@Injectable()
export class TaskTimerStatusService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Retrieves the employee's currently active timer (running or open pause).
   * Live elapsed seconds are computed strictly on the backend using server time.
   */
  async getActiveTimer(actorUserId: string, actorUserType?: string) {
    if (actorUserType === 'CLIENT') {
      throw new ForbiddenException('Client users cannot access internal time records.');
    }

    const running = await this.prisma.taskTimeEntry.findFirst({
      where: {
        userId: actorUserId,
        endedAt: null,
      },
      include: {
        task: {
          select: {
            id: true,
            taskCode: true,
            title: true,
            status: true,
            priority: true,
            department: { select: { id: true, name: true } },
          },
        },
      },
    });

    const now = new Date();

    if (running) {
      const elapsedSeconds = calculateDurationSeconds(running.startedAt, now);
      return {
        hasActiveTimer: true,
        isRunning: true,
        isPaused: false,
        entry: {
          id: running.id,
          taskId: running.taskId,
          workDate: getKolkataDateString(running.workDate),
          startedAt: running.startedAt,
          status: running.status,
          deviceType: running.deviceType,
          elapsedSeconds,
        },
        task: running.task,
        activePause: null,
      };
    }

    const openPause = await this.prisma.taskTimePause.findFirst({
      where: {
        userId: actorUserId,
        resumedAt: null,
      },
      orderBy: { pausedAt: 'desc' },
      include: {
        task: {
          select: {
            id: true,
            taskCode: true,
            title: true,
            status: true,
            priority: true,
            department: { select: { id: true, name: true } },
          },
        },
        precedingEntry: {
          select: {
            id: true,
            startedAt: true,
            endedAt: true,
            durationSeconds: true,
            workDate: true,
          },
        },
      },
    });

    if (openPause) {
      const pauseElapsedSeconds = calculateDurationSeconds(openPause.pausedAt, now);
      return {
        hasActiveTimer: true,
        isRunning: false,
        isPaused: true,
        entry: openPause.precedingEntry
          ? {
              ...openPause.precedingEntry,
              workDate: getKolkataDateString(openPause.precedingEntry.workDate),
            }
          : null,
        task: openPause.task,
        activePause: {
          id: openPause.id,
          taskId: openPause.taskId,
          pausedAt: openPause.pausedAt,
          reason: openPause.reason,
          customDescription: openPause.customDescription,
          pauseElapsedSeconds,
        },
      };
    }

    return {
      hasActiveTimer: false,
      isRunning: false,
      isPaused: false,
      entry: null,
      task: null,
      activePause: null,
    };
  }

  /**
   * Returns the authenticated employee's personal time summary across all tasks worked.
   */
  async getMyTimeSummary(
    actorUserId: string,
    query: QueryMyTimeSummaryDto,
    actorUserType?: string,
  ) {
    if (actorUserType === 'CLIENT') {
      throw new ForbiddenException('Client users cannot access internal time records.');
    }

    const where: Prisma.TaskTimeEntryWhereInput = {
      userId: actorUserId,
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
        task: {
          select: {
            id: true,
            taskCode: true,
            title: true,
            status: true,
          },
        },
        precedingPauses: true,
      },
    });

    const now = new Date();
    let totalWorkingSeconds = 0;
    let totalPausedSeconds = 0;
    const dailyMap = new Map<string, { workingSeconds: number; pausedSeconds: number }>();
    const taskMap = new Map<
      string,
      {
        taskId: string;
        taskCode: string;
        title: string;
        workingSeconds: number;
        pausedSeconds: number;
      }
    >();

    for (const entry of entries) {
      const entryEnd = entry.endedAt || now;
      const segments = splitIntervalByKolkataMidnight(entry.startedAt, entryEnd);

      let entryWorkSec = 0;
      for (const seg of segments) {
        totalWorkingSeconds += seg.durationSeconds;
        entryWorkSec += seg.durationSeconds;
        const current = dailyMap.get(seg.date) || { workingSeconds: 0, pausedSeconds: 0 };
        current.workingSeconds += seg.durationSeconds;
        dailyMap.set(seg.date, current);
      }

      const tStat = taskMap.get(entry.taskId) || {
        taskId: entry.taskId,
        taskCode: entry.task.taskCode,
        title: entry.task.title,
        workingSeconds: 0,
        pausedSeconds: 0,
      };
      tStat.workingSeconds += entryWorkSec;

      for (const pause of entry.precedingPauses) {
        const pauseEnd = pause.resumedAt || now;
        const pauseSegments = splitIntervalByKolkataMidnight(pause.pausedAt, pauseEnd);

        for (const seg of pauseSegments) {
          totalPausedSeconds += seg.durationSeconds;
          tStat.pausedSeconds += seg.durationSeconds;
          const current = dailyMap.get(seg.date) || { workingSeconds: 0, pausedSeconds: 0 };
          current.pausedSeconds += seg.durationSeconds;
          dailyMap.set(seg.date, current);
        }
      }
      taskMap.set(entry.taskId, tStat);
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

    const taskBreakdown = Array.from(taskMap.values()).map((t) => ({
      ...t,
      workingMinutes: Math.round((t.workingSeconds / 60) * 10) / 10,
      workingHours: Math.round((t.workingSeconds / 3600) * 100) / 100,
      pausedMinutes: Math.round((t.pausedSeconds / 60) * 10) / 10,
    }));

    const activeTimer = await this.getActiveTimer(actorUserId);

    return {
      userId: actorUserId,
      totalWorkingSeconds,
      totalWorkingMinutes: Math.round((totalWorkingSeconds / 60) * 10) / 10,
      totalWorkingHours: Math.round((totalWorkingSeconds / 3600) * 100) / 100,
      totalPausedSeconds,
      totalPausedMinutes: Math.round((totalPausedSeconds / 60) * 10) / 10,
      dailyBreakdown,
      taskBreakdown,
      activeTimer,
    };
  }
}
