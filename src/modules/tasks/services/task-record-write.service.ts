import { BadRequestException, ForbiddenException, Injectable, Optional } from '@nestjs/common';
import { UpdateTaskDto } from '../dto/update-task.dto';
import { Prisma, TaskStatus } from '../../../generated/prisma/client';
import { TaskPauseReason } from '../../../generated/prisma/enums';
import { parseCalendarDate } from '../utils/task-calendar-date.util';
import { TaskExecutionService } from '../../projects/services/task-execution.service';
import { PrismaService } from '../../../database/prisma.service';
import { UserScopeService } from '../../users/services/user-scope.service';
import { TaskTimerAutoPauseService } from './task-timer-auto-pause.service';
import { TaskWorkflowAccessService } from './task-workflow-access.service';
import { TaskReadService } from './task-read.service';
import { TaskRecordAccessService } from './task-record-access.service';

@Injectable()
export class TaskRecordWriteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UserScopeService,
    private readonly taskTimerAutoPauseService: TaskTimerAutoPauseService,
    private readonly tasksWorkflowService: TaskWorkflowAccessService,
    private readonly taskReadService: TaskReadService,
    private readonly taskRecordAccessService: TaskRecordAccessService,
    @Optional() private readonly execution?: TaskExecutionService,
  ) {}

  /**
   * Updates permitted task fields.
   */
  async updateTask(taskId: string, actorUserId: string, actorUserType: string, dto: UpdateTaskDto) {
    // Assert task exists and is visible to actor
    const existingTask = await this.taskReadService.findTaskById(taskId, actorUserId, actorUserType, true);

    if (existingTask.deletedAt) {
      throw new BadRequestException('Cannot modify a deleted task.');
    }

    const updateData: Prisma.TaskUncheckedUpdateInput = {};

    if (dto.title !== undefined) updateData.title = dto.title;
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.priority !== undefined) updateData.priority = dto.priority;
    if (dto.category !== undefined) updateData.category = dto.category;
    if (dto.progress !== undefined) updateData.progress = dto.progress;
    if (dto.startDate !== undefined) updateData.startDate = parseCalendarDate(dto.startDate);
    if (dto.startTime !== undefined) updateData.startTime = dto.startTime ? dto.startTime.trim() : null;
    if (dto.dueDate !== undefined) updateData.dueDate = parseCalendarDate(dto.dueDate);
    if (dto.endTime !== undefined) updateData.endTime = dto.endTime ? dto.endTime.trim() : null;
    if (dto.estimatedHours !== undefined) {
      updateData.estimatedHours = new Prisma.Decimal(dto.estimatedHours);
    }

    let isStatusChanged = false;
    if (dto.status && dto.status !== existingTask.status) {
      const hasApprovePermission = await this.taskRecordAccessService.checkUserPermission(actorUserId, 'tasks.approve');
      const hasInstallationApproval = hasApprovePermission &&
        await this.usersService.resolveActorDataScope(actorUserId, actorUserType, 'tasks.approve') === 'ALL';
      this.tasksWorkflowService.validateStatusTransition(
        existingTask.status,
        dto.status,
        actorUserType,
        existingTask.assigneeId === actorUserId,
        hasApprovePermission,
        hasInstallationApproval,
      );
      isStatusChanged = true;
      updateData.status = dto.status;
      if (dto.status === TaskStatus.COMPLETED && dto.progress === undefined) {
        updateData.progress = 100;
      }
    }

    return this.prisma.$transaction(
      async (tx) => {
        // Auto-pause timer if transitioning to non-working status
        if (
          isStatusChanged &&
          existingTask.assigneeId &&
          (dto.status === TaskStatus.COMPLETED ||
            dto.status === TaskStatus.CANCELLED ||
            dto.status === TaskStatus.ON_HOLD ||
            dto.status === TaskStatus.IN_REVIEW)
        ) {
          await this.taskTimerAutoPauseService.autoPauseRunningTask(
            existingTask.assigneeId,
            TaskPauseReason.TASK_STATUS_CHANGE,
            `Task status changed to ${dto.status}`,
            tx,
          );
        }

        const context = await this.execution?.update(tx, { sub: actorUserId, userType: actorUserType }, existingTask, dto);
        await tx.task.update({
          where: { id: taskId },
          data: { ...updateData, ...context },
        });

        // Record status change history if status altered
        if (isStatusChanged) {
          await tx.taskStatusHistory.create({
            data: {
              taskId,
              previousStatus: existingTask.status,
              newStatus: dto.status!,
              changedById: actorUserId,
              comment: dto.statusComment || 'Task status updated.',
            },
          });
        }

        // Update tags if provided
        if (dto.tags !== undefined) {
          // Remove old mappings
          await tx.taskTagMapping.deleteMany({ where: { taskId } });

          for (const tagName of dto.tags) {
            const cleanName = tagName.trim().toLowerCase();
            if (cleanName) {
              const tag = await tx.taskTag.upsert({
                where: { name: cleanName },
                update: {},
                create: { name: cleanName },
              });
              await tx.taskTagMapping.create({
                data: { taskId, tagId: tag.id },
              });
            }
          }
        }

        // Record activity log
        await tx.taskActivityLog.create({
          data: {
            taskId,
            performedBy: actorUserId,
            action: 'TASK_UPDATED',
            metadata: {
              updatedFields: Object.keys(dto),
              previousStatus: isStatusChanged ? existingTask.status : undefined,
              newStatus: isStatusChanged ? dto.status : undefined,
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
  }

  /**
   * Soft-deletes a task.
   */
  async deleteTask(taskId: string, actorUserId: string, actorUserType: string) {
    if (!['EMPLOYEE', 'SUPER_ADMIN'].includes(actorUserType)) {
      throw new ForbiddenException('Client users cannot delete tasks.');
    }

    const task = await this.taskReadService.findTaskById(taskId, actorUserId, actorUserType, true);

    if (task.deletedAt) {
      throw new BadRequestException('Task is already deleted.');
    }

    return this.prisma.$transaction(async (tx) => {
      if (task.projectId) await this.execution?.assignment(tx, { sub: actorUserId, userType: actorUserType }, task.projectId, null);
      if (task.batchId) await this.execution?.training.assignment(tx, { sub: actorUserId, userType: actorUserType }, task.batchId, null);
      await tx.task.update({
        where: { id: taskId },
        data: { deletedAt: new Date() },
      });

      await tx.taskActivityLog.create({
        data: {
          taskId,
          performedBy: actorUserId,
          action: 'TASK_DELETED',
          metadata: { taskCode: task.taskCode },
        },
      });

      return { success: true, message: 'Task soft-deleted successfully.' };
    });
  }
}
