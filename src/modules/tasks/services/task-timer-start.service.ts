import { BadRequestException, ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { DeviceType, Prisma, SessionStatus, TaskPauseReason, TaskStatus, TaskTimerStatus } from '../../../generated/prisma/client';
import { calculateDurationSeconds, getKolkataDateString, parseKolkataDateToUtc } from '../utils/task-time.util';
import { PlayTaskTimerDto } from '../dto/play-task-timer.dto';
import { ResumeTaskTimerDto } from '../dto/resume-task-timer.dto';
import { TaskTimerAccessService } from './task-timer-access.service';

@Injectable()
export class TaskTimerStartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly taskTimerAccessService: TaskTimerAccessService,
  ) {}

  /**
   * Starts or plays a timer on the specified task.
   * If another task is currently running for this employee, it is automatically
   * paused with reason TASK_SWITCH.
   * If the task is currently in TODO status, advances it to IN_PROGRESS.
   * Guaranteed at-most-once running timer per employee via MySQL Tier 1 user locks.
   */
  async playTimer(
    taskId: string,
    actorUserId: string,
    actorUserType: string,
    dto: PlayTaskTimerDto,
    sessionId?: string,
  ) {
    return this.executeStartOrResumeTimer(taskId, actorUserId, actorUserType, dto, false, sessionId);
  }

  /**
   * Resumes a paused timer on the specified task.
   * Auto-pauses any other running task if necessary.
   * Closes any open pause on this task and links followingTimeEntryId.
   */
  async resumeTimer(
    taskId: string,
    actorUserId: string,
    actorUserType: string,
    dto: ResumeTaskTimerDto,
    sessionId?: string,
  ) {
    return this.executeStartOrResumeTimer(taskId, actorUserId, actorUserType, dto, true, sessionId);
  }

  /**
   * Internal shared implementation for play and resume operations to guarantee
   * identical state invariants, lock acquisition order, and zero code duplication.
   */
  private async executeStartOrResumeTimer(
    taskId: string,
    actorUserId: string,
    actorUserType: string,
    dto: PlayTaskTimerDto | ResumeTaskTimerDto,
    isResumeAction: boolean,
    sessionId?: string,
  ) {
    const task = await this.taskTimerAccessService.verifyTaskWorkerAccess(taskId, actorUserId, actorUserType);
    if (task.status === TaskStatus.COMPLETED || task.status === TaskStatus.CANCELLED) {
      throw new BadRequestException(`Cannot operate timer on a ${task.status} task.`);
    }

    const maxRetries = 5;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            // TIER 1: Exclusive user row lock in clustered index order
            await tx.$queryRaw`
              SELECT id FROM users WHERE id = ${actorUserId} FOR UPDATE
            `;

            // If sessionId is present, verify under Tier 1 lock that session is still ACTIVE
            if (sessionId) {
              const session = await tx.userSession.findUnique({
                where: { id: sessionId },
                select: { status: true },
              });
              if (!session || session.status !== SessionStatus.ACTIVE) {
                throw new UnauthorizedException('Session has been revoked or expired.');
              }
            }

            // TIER 2: Exclusive task row lock
            const lockedTasks = await tx.$queryRaw<
              Array<{ id: string; task_code: string; status: TaskStatus; deleted_at: Date | null }>
            >`
              SELECT id, task_code, status, deleted_at FROM tasks WHERE id = ${taskId} FOR UPDATE
            `;

            if (!lockedTasks || lockedTasks.length === 0 || lockedTasks[0].deleted_at) {
              throw new NotFoundException('Task not found.');
            }

            const lockedTask = lockedTasks[0];
            if (
              lockedTask.status === TaskStatus.COMPLETED ||
              lockedTask.status === TaskStatus.CANCELLED
            ) {
              throw new BadRequestException(
                `Cannot operate timer on a ${lockedTask.status} task.`,
              );
            }

            // Check if employee already has an active running timer (ended_at IS NULL)
            const runningEntries = await tx.$queryRaw<
              Array<{ id: string; task_id: string; started_at: Date; work_date: Date }>
            >`
              SELECT id, task_id, started_at, work_date 
              FROM task_time_entries 
              WHERE user_id = ${actorUserId} AND ended_at IS NULL 
              LIMIT 1 
              FOR UPDATE
            `;

            const now = new Date();

            if (runningEntries && runningEntries.length > 0) {
              const currentRunning = runningEntries[0];

              // Idempotent: If timer is ALREADY running on this exact task, return existing state
              if (currentRunning.task_id === taskId) {
                const elapsedSeconds = calculateDurationSeconds(
                  new Date(currentRunning.started_at),
                  now,
                );
                return {
                  message: 'Timer is already running on this task.',
                  isTaskSwitch: false,
                  entry: {
                    id: currentRunning.id,
                    taskId,
                    userId: actorUserId,
                    startedAt: currentRunning.started_at,
                    workDate: getKolkataDateString(currentRunning.work_date),
                    status: TaskTimerStatus.RUNNING,
                    elapsedSeconds,
                  },
                };
              }

              // Running on a DIFFERENT task: Auto-Pause previous task with TASK_SWITCH
              const switchDuration = calculateDurationSeconds(
                new Date(currentRunning.started_at),
                now,
              );

              await tx.taskTimeEntry.update({
                where: { id: currentRunning.id },
                data: {
                  endedAt: now,
                  durationSeconds: switchDuration,
                  status: TaskTimerStatus.PAUSED,
                },
              });

              await tx.taskTimePause.create({
                data: {
                  taskId: currentRunning.task_id,
                  userId: actorUserId,
                  precedingTimeEntryId: currentRunning.id,
                  pausedAt: now,
                  reason: TaskPauseReason.TASK_SWITCH,
                  customDescription: `Switched to task ${lockedTask.task_code}`,
                },
              });

              await tx.taskActivityLog.create({
                data: {
                  taskId: currentRunning.task_id,
                  performedBy: actorUserId,
                  action: 'TIMER_PAUSED_TASK_SWITCH',
                  metadata: {
                    switchedToTaskId: taskId,
                    durationSeconds: switchDuration,
                  },
                },
              });
            }

            // Find any open pause on THIS task to close and link
            const openPauses = await tx.$queryRaw<
              Array<{ id: string; paused_at: Date }>
            >`
              SELECT id, paused_at 
              FROM task_time_pauses 
              WHERE user_id = ${actorUserId} AND task_id = ${taskId} AND resumed_at IS NULL 
              ORDER BY paused_at DESC 
              LIMIT 1 
              FOR UPDATE
            `;

            // Insert new immutable work entry
            const workDate = parseKolkataDateToUtc(now);
            const newEntry = await tx.taskTimeEntry.create({
              data: {
                taskId,
                userId: actorUserId,
                workDate,
                startedAt: now,
                endedAt: null,
                durationSeconds: 0,
                status: TaskTimerStatus.RUNNING,
                deviceType: dto.deviceType || DeviceType.WEB,
                ipAddress: dto.ipAddress || null,
                userAgent: dto.userAgent || null,
              },
            });

            // Close open pause if one existed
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
                  followingTimeEntryId: newEntry.id,
                },
              });
            }

            // If task was in TODO or REOPENED, advance to IN_PROGRESS and record status history
            if (lockedTask.status === TaskStatus.TODO || lockedTask.status === TaskStatus.REOPENED) {
              const prevStatus = lockedTask.status;
              await tx.task.update({
                where: { id: taskId },
                data: { status: TaskStatus.IN_PROGRESS },
              });

              await tx.taskStatusHistory.create({
                data: {
                  taskId,
                  previousStatus: prevStatus,
                  newStatus: TaskStatus.IN_PROGRESS,
                  changedById: actorUserId,
                  comment: isResumeAction ? 'Timer resumed' : 'Timer started',
                },
              });
            }

            // Audit log
            await tx.taskActivityLog.create({
              data: {
                taskId,
                performedBy: actorUserId,
                action: isResumeAction ? 'TIMER_RESUMED' : 'TIMER_STARTED',
                metadata: {
                  timeEntryId: newEntry.id,
                  deviceType: dto.deviceType || DeviceType.WEB,
                },
              },
            });

            return {
              message: isResumeAction
                ? 'Timer resumed successfully.'
                : 'Timer started successfully.',
              isTaskSwitch: runningEntries && runningEntries.length > 0,
              entry: {
                id: newEntry.id,
                taskId: newEntry.taskId,
                userId: newEntry.userId,
                workDate: getKolkataDateString(newEntry.workDate),
                startedAt: newEntry.startedAt,
                status: newEntry.status,
                elapsedSeconds: 0,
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
          error.message?.includes('uq_one_running_timer_per_user')
        ) {
          throw new ConflictException(
            'Another timer is already running for this user.',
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
      'Failed to acquire timer lock due to concurrent load. Please retry.',
    );
  }
}
