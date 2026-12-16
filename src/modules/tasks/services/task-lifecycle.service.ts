import { TaskRecordAccessService } from './task-record-access.service';
import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { TaskPauseReason, TaskStatus } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { TaskTimerAutoPauseService } from './task-timer-auto-pause.service';
import { TaskWorkflowAccessService } from './task-workflow-access.service';

@Injectable()
export class TaskLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly taskTimerAutoPauseService: TaskTimerAutoPauseService,
    private readonly taskWorkflowAccessService: TaskWorkflowAccessService,
    private readonly taskRecordAccessService: TaskRecordAccessService,
  ) {}

  /**
   * Explicitly cancels a task.
   */
  async cancelTask(taskId: string, actorUserId: string, actorUserType: string, reason?: string) {
    const task = await this.taskWorkflowAccessService.assertTaskVisible(taskId, actorUserId, actorUserType, 'tasks.update');

    if (task.status === TaskStatus.CANCELLED) {
      throw new BadRequestException('Task is already cancelled.');
    }
    if (task.status === TaskStatus.COMPLETED) {
      throw new BadRequestException('Cannot cancel an already completed task.');
    }

    if (
      task.createdById !== actorUserId &&
      task.assigneeId !== actorUserId &&
      actorUserType !== 'SUPER_ADMIN'
    ) {
      const canUpdate = await this.taskRecordAccessService.checkUserPermission(actorUserId, 'tasks.update');
      if (!canUpdate) {
        throw new ForbiddenException('You do not have permission to cancel this task.');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      if (task.assigneeId) {
        await this.taskTimerAutoPauseService.autoPauseRunningTask(
          task.assigneeId,
          TaskPauseReason.TASK_STATUS_CHANGE,
          'Task cancelled',
          tx,
        );
      }

      const previousStatus = task.status;
      await tx.task.update({
        where: { id: taskId },
        data: { status: TaskStatus.CANCELLED },
      });

      await tx.taskStatusHistory.create({
        data: {
          taskId,
          previousStatus,
          newStatus: TaskStatus.CANCELLED,
          changedById: actorUserId,
          comment: reason || 'Task cancelled',
        },
      });

      await tx.taskActivityLog.create({
        data: {
          taskId,
          performedBy: actorUserId,
          action: 'TASK_CANCELLED',
          metadata: { previousStatus, reason },
        },
      });

      return {
        success: true,
        message: 'Task cancelled successfully.',
        data: { taskId, status: TaskStatus.CANCELLED },
      };
    });
  }

  /**
   * Reopens a completed or cancelled task.
   */
  async reopenTask(taskId: string, actorUserId: string, actorUserType: string, reason?: string) {
    const task = await this.taskWorkflowAccessService.assertTaskVisible(taskId, actorUserId, actorUserType, 'tasks.approve');

    if (task.status !== TaskStatus.COMPLETED && task.status !== TaskStatus.CANCELLED) {
      throw new BadRequestException(
        `Cannot reopen task from status ${task.status}. Reopen is only for COMPLETED or CANCELLED tasks.`,
      );
    }

    if (actorUserType !== 'SUPER_ADMIN') {
      const hasApprove = await this.taskRecordAccessService.checkUserPermission(actorUserId, 'tasks.approve');
      if (!hasApprove) {
        throw new ForbiddenException(
          'Only authorized reviewers or administrators can reopen completed or cancelled tasks.',
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const previousStatus = task.status;
      await tx.task.update({
        where: { id: taskId },
        data: { status: TaskStatus.REOPENED },
      });

      await tx.taskStatusHistory.create({
        data: {
          taskId,
          previousStatus,
          newStatus: TaskStatus.REOPENED,
          changedById: actorUserId,
          comment: reason || 'Task reopened',
        },
      });

      await tx.taskActivityLog.create({
        data: {
          taskId,
          performedBy: actorUserId,
          action: 'TASK_REOPENED',
          metadata: { previousStatus, reason },
        },
      });

      return {
        success: true,
        message: 'Task reopened successfully.',
        data: { taskId, status: TaskStatus.REOPENED },
      };
    });
  }
}
