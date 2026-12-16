import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, Injectable, Logger, Optional } from '@nestjs/common';
import { AssignTaskDto } from '../dto/assign-task.dto';
import { Prisma, RecordStatus, TaskStatus } from '../../../generated/prisma/client';
import { TaskPauseReason, TaskTimerStatus } from '../../../generated/prisma/enums';
import { StaleAssigneeDiscoveryException } from '../types/task-assignment-conflict.types';
import { TaskExecutionService } from '../../projects/services/task-execution.service';
import { PrismaService } from '../../../database/prisma.service';
import { TaskRecordAccessService } from './task-record-access.service';
import { TaskReadService } from './task-read.service';

@Injectable()
export class TaskAssignmentService {
  private readonly logger = new Logger('TasksService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly taskRecordAccessService: TaskRecordAccessService,
    private readonly taskReadService: TaskReadService,
    @Optional() private readonly execution?: TaskExecutionService,
  ) {}

  /**
   * Reassigns a task using the approved 3-tier lock hierarchy and closed discovery loop.
   */
  async reassignTask(taskId: string, actorUserId: string, actorUserType: string, dto: AssignTaskDto, maxDiscoveryRetries = 3) {
    if (!['EMPLOYEE', 'SUPER_ADMIN'].includes(actorUserType)) {
      throw new ForbiddenException('Client users cannot reassign tasks.');
    }

    // Permission check: actor must have tasks.reassign or tasks.assign
    if (actorUserType !== 'SUPER_ADMIN') {
      const canReassign =
        (await this.taskRecordAccessService.checkUserPermission(actorUserId, 'tasks.reassign')) ||
        (await this.taskRecordAccessService.checkUserPermission(actorUserId, 'tasks.assign'));

      if (!canReassign) {
        throw new ForbiddenException(
          'You do not have permission to reassign tasks.',
        );
      }
    }

    const visible = await this.taskReadService.findTaskById(taskId, actorUserId, actorUserType, true);

    const targetNewAssigneeId = dto.assigneeId || null;

    // Validate new assignee if provided
    let newAssigneeDeptId: string | null = null;
    if (targetNewAssigneeId) {
      const newAssigneeUser = await this.prisma.user.findUnique({
        where: { id: targetNewAssigneeId },
        include: { userType: true },
      });

      if (!newAssigneeUser || newAssigneeUser.deletedAt || newAssigneeUser.status !== RecordStatus.ACTIVE) {
        throw new BadRequestException('Target new assignee user is invalid or inactive.');
      }

      if ((!newAssigneeUser.userType || !['EMPLOYEE', 'SUPER_ADMIN'].includes(newAssigneeUser.userType.code))) {
        throw new BadRequestException('Tasks must be assigned to an active internal account.');
      }

      if (actorUserType === 'EMPLOYEE' && newAssigneeUser.userType.code !== 'EMPLOYEE') {
        throw new ForbiddenException('Employees cannot assign tasks to the protected Super Admin.');
      }

      newAssigneeDeptId = await this.taskRecordAccessService.resolveUserDepartment(targetNewAssigneeId);
    }

    let discoveryAttempt = 0;
    let knownAssigneeId: string | null = null;

    while (discoveryAttempt < maxDiscoveryRetries) {
      discoveryAttempt++;

      if (discoveryAttempt === 1) {
        const preliminary = await this.prisma.task.findUnique({
          where: { id: taskId },
          select: { id: true, assigneeId: true, deletedAt: true },
        });

        if (!preliminary || preliminary.deletedAt) {
          throw new NotFoundException('Task not found.');
        }

        knownAssigneeId = preliminary.assigneeId;
      }

      try {
        return await this.prisma.$transaction(
          async (tx) => {
            // TIER 1: Lock candidate user rows in ascending ID order
            const candidateUserIds = Array.from(
              new Set([actorUserId, targetNewAssigneeId, knownAssigneeId].filter(Boolean) as string[]),
            ).sort();

            await tx.$queryRaw`
              SELECT id FROM users 
              WHERE id IN (${Prisma.join(candidateUserIds)}) 
              ORDER BY id ASC 
              FOR UPDATE
            `;

            const project = visible.projectId && await this.execution?.assignment(tx,
              { sub: actorUserId, userType: actorUserType }, visible.projectId, targetNewAssigneeId);

            const batch = visible.batchId && await this.execution?.training.assignment(tx,
              { sub: actorUserId, userType: actorUserType }, visible.batchId, targetNewAssigneeId);

            // TIER 2: Lock the task row
            const [task] = await tx.$queryRaw<any[]>`
              SELECT id, assignee_id, department_id, status, deleted_at, project_id, batch_id 
              FROM tasks 
              WHERE id = ${taskId} 
              FOR UPDATE
            `;

            if (!task || task.deleted_at) {
              throw new NotFoundException('Task not found.');
            }

            // VERIFICATION LOOP: Verify actual assignee inclusion
            const actualAssigneeId: string | null = task.assignee_id;
            if (actualAssigneeId && !candidateUserIds.includes(actualAssigneeId)) {
              knownAssigneeId = actualAssigneeId;
              throw new StaleAssigneeDiscoveryException(actualAssigneeId);
            }

            if ([TaskStatus.COMPLETED, TaskStatus.CANCELLED].includes(task.status)) {
              throw new BadRequestException('Cannot reassign a completed or cancelled task.');
            }

            // Department updates to new assignee's department (or retains creator's department if unassigned)
            if ((task.project_id ?? null) !== (visible.projectId ?? null) || (task.batch_id ?? null) !== (visible.batchId ?? null))
              throw new ConflictException('The Task context changed. Retry after reloading.');
            if ((project || batch) && actualAssigneeId !== targetNewAssigneeId && await tx.workLog.count({
              where: { taskId, timerState: { in: ['RUNNING', 'PAUSED'] } },
            })) throw new ConflictException('Stop the active Task Work Log before reassignment.');
            const targetDepartmentId = (project && project.departmentId) || (batch && batch.departmentId) || newAssigneeDeptId || task.department_id;

            // If the previous assignee has an active running timer on this task, cleanly auto-pause it to preserve their work history
            if (actualAssigneeId && actualAssigneeId !== targetNewAssigneeId) {
              const activeTimer = await tx.$queryRaw<
                Array<{ id: string; started_at: Date }>
              >`
                SELECT id, started_at FROM task_time_entries 
                WHERE user_id = ${actualAssigneeId} AND task_id = ${taskId} AND ended_at IS NULL 
                LIMIT 1 FOR UPDATE
              `;

              if (activeTimer && activeTimer.length > 0) {
                const now = new Date();
                const startedAt = new Date(activeTimer[0].started_at);
                const durationSeconds = Math.max(
                  0,
                  Math.floor((now.getTime() - startedAt.getTime()) / 1000),
                );
                await tx.taskTimeEntry.update({
                  where: { id: activeTimer[0].id },
                  data: {
                    endedAt: now,
                    durationSeconds,
                    status: TaskTimerStatus.PAUSED,
                  },
                });

                await tx.taskTimePause.create({
                  data: {
                    taskId,
                    userId: actualAssigneeId,
                    precedingTimeEntryId: activeTimer[0].id,
                    pausedAt: now,
                    reason: TaskPauseReason.TASK_SWITCH,
                    customDescription: 'Task reassigned to another employee',
                  },
                });
              }
            }

            // Atomic update on tasks table
            await tx.task.update({
              where: { id: taskId },
              data: {
                assigneeId: targetNewAssigneeId,
                assignedById: actorUserId,
                assignedAt: targetNewAssigneeId ? new Date() : null,
                departmentId: targetDepartmentId,
              },
            });

            // Insert assignment history row
            await tx.taskAssignmentHistory.create({
              data: {
                taskId,
                previousAssigneeId: actualAssigneeId,
                newAssigneeId: targetNewAssigneeId,
                assignedById: actorUserId,
                reason: dto.reason || 'Task reassigned.',
                assignedAt: new Date(),
              },
            });

            // Record activity log
            await tx.taskActivityLog.create({
              data: {
                taskId,
                performedBy: actorUserId,
                action: 'TASK_REASSIGNED',
                metadata: {
                  previousAssigneeId: actualAssigneeId,
                  newAssigneeId: targetNewAssigneeId,
                  reason: dto.reason,
                },
              },
            });

            return tx.task.findUniqueOrThrow({
              where: { id: taskId },
              include: {
                createdByUser: {
                  select: { id: true, userCode: true, name: true, email: true },
                },
                assignee: {
                  select: { id: true, userCode: true, name: true, email: true },
                },
                assignedByUser: {
                  select: { id: true, userCode: true, name: true, email: true },
                },
                department: {
                  select: { id: true, code: true, name: true },
                },
                tagMappings: {
                  include: { tag: true },
                },
              },
            });
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
            timeout: 10000,
          },
        );
      } catch (error: any) {
        if (error instanceof StaleAssigneeDiscoveryException && discoveryAttempt < maxDiscoveryRetries) {
          this.logger.warn(
            `Concurrent reassignment detected on task ${taskId}. Retrying with assignee ${knownAssigneeId}... (Attempt ${discoveryAttempt})`,
          );
          continue;
        }

        // Retry on MySQL deadlock (1213) or lock wait timeout (1205)
        const isDeadlock =
          error.code === 'P2034' ||
          error.message?.includes('1213') ||
          error.message?.includes('Deadlock');
        const isLockTimeout =
          error.message?.includes('1205') ||
          error.message?.includes('Lock wait timeout');

        if ((isDeadlock || isLockTimeout) && discoveryAttempt < maxDiscoveryRetries) {
          const jitter = Math.floor(Math.random() * 50);
          const delay = Math.pow(2, discoveryAttempt) * 50 + jitter;
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        }

        throw error;
      }
    }

    throw new ConflictException(
      'Failed to acquire consistent assignment locks due to high concurrent reassignment volume. Please retry.',
    );
  }
}
