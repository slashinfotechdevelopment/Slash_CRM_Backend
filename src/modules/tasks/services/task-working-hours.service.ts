import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { UserScopeService } from '../../users/services/user-scope.service';
import { resolveActorTaskContext } from '../utils/task-visibility.util';
import { calculateDurationSeconds, getKolkataDateString, IST_OFFSET_MS, parseKolkataDateToUtc, splitIntervalByKolkataMidnight } from '../utils/task-time.util';
import { DataScope } from '../../../generated/prisma/enums';
import { Prisma } from '../../../generated/prisma/client';
import { QueryWorkingHoursReportDto } from '../dto/query-working-hours-report.dto';

@Injectable()
export class TaskWorkingHoursService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UserScopeService,
  ) {}

  /**
   * 5. Employee Working Hours Report (GET /api/tasks/reports/working-hours)
   * Daily breakdown split at Asia/Kolkata midnight (18:30 UTC), excluding paused duration.
   */
  async getWorkingHoursReport(
    actorUserId: string,
    actorUserType: string,
    query: QueryWorkingHoursReportDto,
  ) {
    if (actorUserType === 'CLIENT') {
      throw new ForbiddenException('Client accounts cannot access working hours reports.');
    }

    const actorContext = await resolveActorTaskContext(
      this.prisma,
      this.usersService,
      actorUserId,
      actorUserType,
      'tasks.time.view',
    );

    // If actor has OWN scope or doesn't have broader permissions, restrict to own hours
    if (actorContext.effectiveDataScope === DataScope.OWN) {
      if (query.employeeId && query.employeeId !== actorUserId) {
        throw new ForbiddenException('You can only view your own working hours.');
      }
      query.employeeId = actorUserId;
    } else if (actorContext.effectiveDataScope === DataScope.DEPARTMENT) {
      if (query.departmentId && !actorContext.departmentIds.includes(query.departmentId)) {
        throw new ForbiddenException('Access denied to specified department.');
      }
      if (query.employeeId) {
        const inDept = await this.prisma.userDepartment.findFirst({
          where: {
            userId: query.employeeId,
            departmentId: { in: actorContext.departmentIds },
          },
        });
        if (!inDept) {
          throw new ForbiddenException('Employee is not in your authorized departments.');
        }
      }
    }

    let rangeStartUtc: Date | undefined;
    let rangeEndUtc: Date | undefined;

    if (query.startDate) {
      rangeStartUtc = new Date(parseKolkataDateToUtc(query.startDate).getTime() - IST_OFFSET_MS);
    }
    if (query.endDate) {
      rangeEndUtc = new Date(
        parseKolkataDateToUtc(query.endDate).getTime() + 24 * 60 * 60 * 1000 - IST_OFFSET_MS,
      );
    }

    const timeEntryWhere: Prisma.TaskTimeEntryWhereInput = {
      isSuperseded: false,
    };

    if (query.employeeId) {
      timeEntryWhere.userId = query.employeeId;
    } else if (actorContext.effectiveDataScope === DataScope.DEPARTMENT) {
      timeEntryWhere.user = {
        departments: { some: { departmentId: { in: actorContext.departmentIds } } },
      };
    }

    if (query.departmentId) {
      timeEntryWhere.task = { departmentId: query.departmentId };
    }

    // Date-range filters include overlapping intervals, not just start dates
    const overlapConditions: Prisma.TaskTimeEntryWhereInput[] = [];
    if (rangeStartUtc) {
      overlapConditions.push({
        OR: [{ endedAt: { gte: rangeStartUtc } }, { endedAt: null }],
      });
    }
    if (rangeEndUtc) {
      overlapConditions.push({
        startedAt: { lt: rangeEndUtc },
      });
    }
    if (overlapConditions.length > 0) {
      timeEntryWhere.AND = overlapConditions;
    }

    const entries = await this.prisma.taskTimeEntry.findMany({
      where: timeEntryWhere,
      include: {
        user: { select: { id: true, userCode: true, name: true, email: true } },
        task: { select: { id: true, taskCode: true, title: true } },
      },
      orderBy: [{ startedAt: 'asc' }],
    });

    const pauseWhere: Prisma.TaskTimePauseWhereInput = {};

    if (query.employeeId) {
      pauseWhere.userId = query.employeeId;
    } else if (actorContext.effectiveDataScope === DataScope.DEPARTMENT) {
      pauseWhere.user = {
        departments: { some: { departmentId: { in: actorContext.departmentIds } } },
      };
    }

    if (query.departmentId) {
      pauseWhere.task = { departmentId: query.departmentId };
    }

    const pauseOverlapConditions: Prisma.TaskTimePauseWhereInput[] = [];
    if (rangeStartUtc) {
      pauseOverlapConditions.push({
        OR: [{ resumedAt: { gte: rangeStartUtc } }, { resumedAt: null }],
      });
    }
    if (rangeEndUtc) {
      pauseOverlapConditions.push({
        pausedAt: { lt: rangeEndUtc },
      });
    }
    if (pauseOverlapConditions.length > 0) {
      pauseWhere.AND = pauseOverlapConditions;
    }

    const pauses = await this.prisma.taskTimePause.findMany({
      where: pauseWhere,
      include: {
        user: { select: { id: true, userCode: true, name: true, email: true } },
      },
      orderBy: [{ pausedAt: 'asc' }],
    });

    interface GroupedDayData {
      userId: string;
      user: { id: string; userCode: string; name: string; email: string };
      workDateStr: string;
      totalWorkingSeconds: number;
      totalPausedSeconds: number;
      sessionCount: number;
      firstStartedAt: Date | null;
      lastStoppedAt: Date | null;
      tasks: Map<
        string,
        { taskId: string; taskCode: string; title: string; durationSeconds: number }
      >;
    }

    const groupsMap = new Map<string, GroupedDayData>();
    const now = new Date();

    const getOrCreateGroup = (
      userId: string,
      user: { id: string; userCode: string; name: string; email: string },
      workDateStr: string,
    ): GroupedDayData => {
      const key = `${userId}_${workDateStr}`;
      if (!groupsMap.has(key)) {
        groupsMap.set(key, {
          userId,
          user,
          workDateStr,
          totalWorkingSeconds: 0,
          totalPausedSeconds: 0,
          sessionCount: 0,
          firstStartedAt: null,
          lastStoppedAt: null,
          tasks: new Map(),
        });
      }
      return groupsMap.get(key)!;
    };

    // 1. Process time entries (work intervals)
    for (const entry of entries) {
      const isFinalized = entry.endedAt != null;
      const effectiveEnd = entry.endedAt || now;

      let segments = splitIntervalByKolkataMidnight(entry.startedAt, effectiveEnd);

      if (segments.length === 0) {
        const fallbackDate = getKolkataDateString(entry.startedAt);
        const fallbackDuration = isFinalized
          ? entry.durationSeconds
          : calculateDurationSeconds(entry.startedAt, now);
        segments = [{ date: fallbackDate, durationSeconds: fallbackDuration }];
      } else if (isFinalized && entry.durationSeconds > 0) {
        // Finalized entries use persisted duration scaled proportionally across segments
        const totalSegmentSeconds = segments.reduce((sum, s) => sum + s.durationSeconds, 0);
        if (totalSegmentSeconds > 0) {
          let allocated = 0;
          for (let i = 0; i < segments.length - 1; i++) {
            const scaled = Math.round(
              (segments[i].durationSeconds / totalSegmentSeconds) * entry.durationSeconds,
            );
            segments[i].durationSeconds = scaled;
            allocated += scaled;
          }
          segments[segments.length - 1].durationSeconds = entry.durationSeconds - allocated;
        }
      }

      for (const segment of segments) {
        if (query.startDate && segment.date < query.startDate) continue;
        if (query.endDate && segment.date > query.endDate) continue;

        const group = getOrCreateGroup(entry.userId, entry.user, segment.date);
        group.totalWorkingSeconds += segment.durationSeconds;
        group.sessionCount += 1;

        const dayStartUtc = new Date(parseKolkataDateToUtc(segment.date).getTime() - IST_OFFSET_MS);
        const dayEndUtc = new Date(dayStartUtc.getTime() + 24 * 60 * 60 * 1000);

        const segmentEffectiveStart = entry.startedAt < dayStartUtc ? dayStartUtc : entry.startedAt;
        const segmentEffectiveEnd = effectiveEnd > dayEndUtc ? dayEndUtc : effectiveEnd;

        if (!group.firstStartedAt || segmentEffectiveStart < group.firstStartedAt) {
          group.firstStartedAt = segmentEffectiveStart;
        }
        if (!group.lastStoppedAt || segmentEffectiveEnd > group.lastStoppedAt) {
          group.lastStoppedAt = segmentEffectiveEnd;
        }

        if (!group.tasks.has(entry.taskId)) {
          group.tasks.set(entry.taskId, {
            taskId: entry.taskId,
            taskCode: entry.task.taskCode,
            title: entry.task.title,
            durationSeconds: 0,
          });
        }
        group.tasks.get(entry.taskId)!.durationSeconds += segment.durationSeconds;
      }
    }

    // 2. Process pauses (finalized and open)
    for (const pause of pauses) {
      const isFinalized = pause.resumedAt != null;
      const effectiveEnd = pause.resumedAt || now;

      let segments = splitIntervalByKolkataMidnight(pause.pausedAt, effectiveEnd);

      if (segments.length === 0) {
        const fallbackDate = getKolkataDateString(pause.pausedAt);
        const fallbackDuration = isFinalized
          ? pause.pauseDurationSeconds
          : calculateDurationSeconds(pause.pausedAt, now);
        segments = [{ date: fallbackDate, durationSeconds: fallbackDuration }];
      } else if (isFinalized && pause.pauseDurationSeconds > 0) {
        const totalSegmentSeconds = segments.reduce((sum, s) => sum + s.durationSeconds, 0);
        if (totalSegmentSeconds > 0) {
          let allocated = 0;
          for (let i = 0; i < segments.length - 1; i++) {
            const scaled = Math.round(
              (segments[i].durationSeconds / totalSegmentSeconds) * pause.pauseDurationSeconds,
            );
            segments[i].durationSeconds = scaled;
            allocated += scaled;
          }
          segments[segments.length - 1].durationSeconds = pause.pauseDurationSeconds - allocated;
        }
      }

      for (const segment of segments) {
        if (query.startDate && segment.date < query.startDate) continue;
        if (query.endDate && segment.date > query.endDate) continue;

        const group = getOrCreateGroup(pause.userId, pause.user, segment.date);
        group.totalPausedSeconds += segment.durationSeconds;
      }
    }

    const sortedGroups = Array.from(groupsMap.values()).sort((a, b) => {
      if (a.workDateStr !== b.workDateStr) {
        return b.workDateStr.localeCompare(a.workDateStr);
      }
      return a.userId.localeCompare(b.userId);
    });

    const totalGroups = sortedGroups.length;
    const page = query.page || 1;
    const limit = query.limit || 20;
    const totalPages = Math.ceil(totalGroups / limit) || 1;
    const startIndex = (page - 1) * limit;
    const paginatedGroups = sortedGroups.slice(startIndex, startIndex + limit);

    const results = paginatedGroups.map((group) => ({
      employee: group.user,
      workDate: group.workDateStr,
      totalWorkingSeconds: group.totalWorkingSeconds,
      totalWorkingHours: Number((group.totalWorkingSeconds / 3600).toFixed(2)),
      totalPausedSeconds: group.totalPausedSeconds,
      totalPausedHours: Number((group.totalPausedSeconds / 3600).toFixed(2)),
      sessionCount: group.sessionCount,
      firstStartedAt: group.firstStartedAt,
      lastStoppedAt: group.lastStoppedAt,
      tasks: Array.from(group.tasks.values()).map((t) => ({
        ...t,
        durationHours: Number((t.durationSeconds / 3600).toFixed(2)),
      })),
    }));

    return {
      success: true,
      message: 'Working hours report retrieved successfully.',
      data: results,
      pagination: {
        page,
        limit,
        totalItems: totalGroups,
        totalPages,
      },
    };
  }
}
