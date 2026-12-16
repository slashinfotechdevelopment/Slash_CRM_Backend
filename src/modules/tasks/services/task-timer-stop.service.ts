import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { Prisma, TaskPauseReason, TaskTimerStatus } from '../../../generated/prisma/client';
import { calculateDurationSeconds } from '../utils/task-time.util';
import { PauseTaskTimerDto } from '../dto/pause-task-timer.dto';
import { StopTaskTimerDto } from '../dto/stop-task-timer.dto';
import { TaskTimerAccessService } from './task-timer-access.service';

@Injectable()
export class TaskTimerStopService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly taskTimerAccessService: TaskTimerAccessService,
  ) {}

  /**
   * Pauses the running timer with a mandatory manual pause reason.
   * Closes active work entry, computes server-authoritative duration,
   * and creates an open pause record.
   */
  async pauseTimer(
    taskId: string,
    actorUserId: string,
    actorUserType: string,
    dto: PauseTaskTimerDto,
  ) {
    if (
      dto.reason === TaskPauseReason.TASK_SWITCH ||
      dto.reason === TaskPauseReason.LOGOUT ||
      dto.reason === TaskPauseReason.TASK_STATUS_CHANGE
    ) {
      throw new BadRequestException(
        `System-generated pause reason ${dto.reason} cannot be manually submitted.`,
      );
    }

    if (
      dto.reason === TaskPauseReason.OTHER &&
      (!dto.customDescription || !dto.customDescription.trim())
    ) {
      throw new BadRequestException(
        'customDescription is required when pause reason is OTHER.',
      );
    }

    await this.taskTimerAccessService.verifyTaskWorkerAccess(taskId, actorUserId, actorUserType);

    const maxRetries = 5;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            // TIER 1: Exclusive user row lock
            await tx.$queryRaw`
              SELECT id FROM users WHERE id = ${actorUserId} FOR UPDATE
            `;

            // Query active running entry for this task
            const runningEntries = await tx.$queryRaw<
              Array<{ id: string; started_at: Date }>
            >`
              SELECT id, started_at 
              FROM task_time_entries 
              WHERE user_id = ${actorUserId} AND task_id = ${taskId} AND ended_at IS NULL 
              LIMIT 1 
              FOR UPDATE
            `;

            if (!runningEntries || runningEntries.length === 0) {
              throw new BadRequestException(
                'No running timer found on this task to pause.',
              );
            }

            const running = runningEntries[0];
            const now = new Date();
            const durationSeconds = calculateDurationSeconds(
              new Date(running.started_at),
              now,
            );

            // 1. Close active work entry
            await tx.taskTimeEntry.update({
              where: { id: running.id },
              data: {
                endedAt: now,
                durationSeconds,
                status: TaskTimerStatus.PAUSED,
              },
            });

            // 2. Create open pause record
            const pause = await tx.taskTimePause.create({
              data: {
                taskId,
                userId: actorUserId,
                precedingTimeEntryId: running.id,
                pausedAt: now,
                reason: dto.reason,
                customDescription: dto.customDescription?.trim() || null,
              },
            });

            // 3. Activity log
            await tx.taskActivityLog.create({
              data: {
                taskId,
                performedBy: actorUserId,
                action: 'TIMER_PAUSED',
                metadata: {
                  timeEntryId: running.id,
                  pauseId: pause.id,
                  reason: dto.reason,
                  durationSeconds,
                },
              },
            });

            return {
              message: 'Timer paused successfully.',
              pause: {
                id: pause.id,
                taskId,
                userId: actorUserId,
                precedingTimeEntryId: running.id,
                pausedAt: pause.pausedAt,
                reason: pause.reason,
                customDescription: pause.customDescription,
              },
              completedEntry: {
                id: running.id,
                durationSeconds,
              },
            };
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
            timeout: 10000,
          },
        );
      } catch (error: any) {
        if (
          error.code === 'P2002' ||
          error.message?.includes('uq_one_open_pause_per_entry')
        ) {
          throw new ConflictException(
            'An open pause already exists for this work entry.',
          );
        }

        const isDeadlock =
          error.code === 'P2034' ||
          error.message?.includes('1213') ||
          error.message?.includes('Deadlock');
        const isLockTimeout =
          error.message?.includes('1205') ||
          error.message?.includes('Lock wait timeout');

        if ((isDeadlock || isLockTimeout) && attempt < maxRetries) {
          const delay = Math.pow(2, attempt) * 50 + Math.floor(Math.random() * 50);
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        }

        throw error;
      }
    }

    throw new ConflictException(
      'Failed to pause timer due to concurrent load. Please retry.',
    );
  }

  /**
   * Explicitly stops the current task work session.
   * Closes any running entry or open pause without deleting history.
   * Does NOT alter task status to COMPLETED.
   */
  async stopTimer(
    taskId: string,
    actorUserId: string,
    actorUserType: string,
    dto: StopTaskTimerDto,
  ) {
    await this.taskTimerAccessService.verifyTaskWorkerAccess(taskId, actorUserId, actorUserType);

    const maxRetries = 5;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            // TIER 1: Exclusive user row lock
            await tx.$queryRaw`
              SELECT id FROM users WHERE id = ${actorUserId} FOR UPDATE
            `;

            // Look for running work entry on this task
            const runningEntries = await tx.$queryRaw<
              Array<{ id: string; started_at: Date }>
            >`
              SELECT id, started_at 
              FROM task_time_entries 
              WHERE user_id = ${actorUserId} AND task_id = ${taskId} AND ended_at IS NULL 
              LIMIT 1 
              FOR UPDATE
            `;

            // Look for open pause on this task
            const openPauses = await tx.$queryRaw<
              Array<{ id: string; preceding_time_entry_id: string | null; paused_at: Date }>
            >`
              SELECT id, preceding_time_entry_id, paused_at 
              FROM task_time_pauses 
              WHERE user_id = ${actorUserId} AND task_id = ${taskId} AND resumed_at IS NULL 
              ORDER BY paused_at DESC 
              LIMIT 1 
              FOR UPDATE
            `;

            if (
              (!runningEntries || runningEntries.length === 0) &&
              (!openPauses || openPauses.length === 0)
            ) {
              throw new BadRequestException(
                'No running timer or open pause found on this task to stop.',
              );
            }

            const now = new Date();
            let stoppedEntryId: string | null = null;
            let sessionDurationSeconds = 0;

            if (runningEntries && runningEntries.length > 0) {
              const running = runningEntries[0];
              stoppedEntryId = running.id;
              sessionDurationSeconds = calculateDurationSeconds(
                new Date(running.started_at),
                now,
              );

              await tx.taskTimeEntry.update({
                where: { id: running.id },
                data: {
                  endedAt: now,
                  durationSeconds: sessionDurationSeconds,
                  status: TaskTimerStatus.STOPPED,
                },
              });
            }

            if (openPauses && openPauses.length > 0) {
              const openPause = openPauses[0];
              const pauseDurationSeconds = calculateDurationSeconds(
                new Date(openPause.paused_at),
                now,
              );

              await tx.taskTimePause.update({
                where: { id: openPause.id },
                data: {
                  resumedAt: now,
                  pauseDurationSeconds,
                },
              });

              if (openPause.preceding_time_entry_id) {
                await tx.taskTimeEntry.update({
                  where: { id: openPause.preceding_time_entry_id },
                  data: {
                    status: TaskTimerStatus.STOPPED,
                  },
                });
                stoppedEntryId = openPause.preceding_time_entry_id;
              }
            }

            await tx.taskActivityLog.create({
              data: {
                taskId,
                performedBy: actorUserId,
                action: 'TIMER_STOPPED',
                metadata: {
                  timeEntryId: stoppedEntryId,
                  finalComment: dto.finalComment?.trim() || null,
                },
              },
            });

            return {
              message: 'Timer stopped successfully.',
              stoppedEntryId,
              durationSeconds: sessionDurationSeconds,
            };
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
            timeout: 10000,
          },
        );
      } catch (error: any) {
        const isDeadlock =
          error.code === 'P2034' ||
          error.message?.includes('1213') ||
          error.message?.includes('Deadlock');
        const isLockTimeout =
          error.message?.includes('1205') ||
          error.message?.includes('Lock wait timeout');

        if ((isDeadlock || isLockTimeout) && attempt < maxRetries) {
          const delay = Math.pow(2, attempt) * 50 + Math.floor(Math.random() * 50);
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        }

        throw error;
      }
    }

    throw new ConflictException(
      'Failed to stop timer due to concurrent load. Please retry.',
    );
  }
}
