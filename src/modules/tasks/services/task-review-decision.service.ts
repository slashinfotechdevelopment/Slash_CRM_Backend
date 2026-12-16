import { BadRequestException, ForbiddenException, NotFoundException, Injectable } from '@nestjs/common';
import { TaskPauseReason, TaskReviewOutcome, TaskStatus } from '../../../generated/prisma/client';
import { ApproveTaskReviewDto } from '../dto/approve-task-review.dto';
import { RequestChangesDto } from '../dto/request-changes.dto';
import { RejectTaskReviewDto } from '../dto/reject-task-review.dto';
import { PrismaService } from '../../../database/prisma.service';
import { TaskTimerAutoPauseService } from './task-timer-auto-pause.service';
import { TaskWorkflowAccessService } from './task-workflow-access.service';

@Injectable()
export class TaskReviewDecisionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly taskTimerAutoPauseService: TaskTimerAutoPauseService,
    private readonly taskWorkflowAccessService: TaskWorkflowAccessService,
  ) {}

  /**
   * Approves a task review, marking the task COMPLETED.
   */
  async approveTaskReview(taskId: string, reviewId: string | undefined, actorUserId: string, actorUserType: string, dto: ApproveTaskReviewDto) {
    const task = await this.taskWorkflowAccessService.assertTaskVisible(taskId, actorUserId, actorUserType, 'tasks.approve');

    if (task.status !== TaskStatus.IN_REVIEW) {
      throw new BadRequestException('Task is not currently in review.');
    }

    const review = await this.resolvePendingReview(taskId, reviewId);

    // Strict Anti-Self-Approval
    if (actorUserType !== 'SUPER_ADMIN') {
      if (task.assigneeId === actorUserId || review.submitterId === actorUserId) {
        throw new ForbiddenException(
          'Anti-self-approval violation: You cannot approve your own submitted task review.',
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Auto-pause running timer if any
      if (task.assigneeId) {
        await this.taskTimerAutoPauseService.autoPauseRunningTask(
          task.assigneeId,
          TaskPauseReason.TASK_STATUS_CHANGE,
          'Task review approved and completed',
          tx,
        );
      }

      // 2. Finalize review record
      const updatedReview = await tx.taskReview.update({
        where: { id: review.id },
        data: {
          reviewerId: actorUserId,
          outcome: TaskReviewOutcome.APPROVED,
          feedback: dto.feedback || 'Approved',
          rating: dto.rating || null,
          reviewedAt: new Date(),
        },
      });

      // 3. Update task to COMPLETED, 100% progress
      await tx.task.update({
        where: { id: taskId },
        data: {
          status: TaskStatus.COMPLETED,
          progress: 100,
        },
      });

      // 4. Record status history
      await tx.taskStatusHistory.create({
        data: {
          taskId,
          previousStatus: TaskStatus.IN_REVIEW,
          newStatus: TaskStatus.COMPLETED,
          changedById: actorUserId,
          comment: dto.feedback || 'Task review approved and completed.',
        },
      });

      // 5. Record activity log
      await tx.taskActivityLog.create({
        data: {
          taskId,
          performedBy: actorUserId,
          action: 'TASK_REVIEW_APPROVED',
          metadata: {
            reviewId: review.id,
            roundNumber: review.roundNumber,
            rating: dto.rating || null,
            feedback: dto.feedback || null,
          },
        },
      });

      return {
        success: true,
        message: 'Task review approved successfully. Task is now COMPLETED.',
        data: {
          taskId,
          status: TaskStatus.COMPLETED,
          review: updatedReview,
        },
      };
    });
  }

  /**
   * Requests changes on a review, moving the task to REOPENED.
   */
  async requestChangesOnReview(taskId: string, reviewId: string | undefined, actorUserId: string, actorUserType: string, dto: RequestChangesDto) {
    const task = await this.taskWorkflowAccessService.assertTaskVisible(taskId, actorUserId, actorUserType, 'tasks.review');

    if (task.status !== TaskStatus.IN_REVIEW) {
      throw new BadRequestException('Task is not currently in review.');
    }

    const review = await this.resolvePendingReview(taskId, reviewId);

    // Anti-Self-Review
    if (actorUserType !== 'SUPER_ADMIN') {
      if (task.assigneeId === actorUserId || review.submitterId === actorUserId) {
        throw new ForbiddenException(
          'Anti-self-approval violation: You cannot request changes on your own submitted task.',
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Update review record
      const updatedReview = await tx.taskReview.update({
        where: { id: review.id },
        data: {
          reviewerId: actorUserId,
          outcome: TaskReviewOutcome.CHANGES_REQUESTED,
          feedback: dto.feedback,
          reviewedAt: new Date(),
        },
      });

      // 2. Move task to REOPENED
      await tx.task.update({
        where: { id: taskId },
        data: { status: TaskStatus.REOPENED },
      });

      // 3. Record status history
      await tx.taskStatusHistory.create({
        data: {
          taskId,
          previousStatus: TaskStatus.IN_REVIEW,
          newStatus: TaskStatus.REOPENED,
          changedById: actorUserId,
          comment: dto.feedback,
        },
      });

      // 4. Record activity log
      await tx.taskActivityLog.create({
        data: {
          taskId,
          performedBy: actorUserId,
          action: 'TASK_REVIEW_CHANGES_REQUESTED',
          metadata: {
            reviewId: review.id,
            roundNumber: review.roundNumber,
            feedback: dto.feedback,
          },
        },
      });

      return {
        success: true,
        message: 'Changes requested on task review. Task is now REOPENED for rework.',
        data: {
          taskId,
          status: TaskStatus.REOPENED,
          review: updatedReview,
        },
      };
    });
  }

  /**
   * Rejects a task review.
   */
  async rejectTaskReview(taskId: string, reviewId: string | undefined, actorUserId: string, actorUserType: string, dto: RejectTaskReviewDto) {
    const task = await this.taskWorkflowAccessService.assertTaskVisible(taskId, actorUserId, actorUserType, 'tasks.approve');

    if (task.status !== TaskStatus.IN_REVIEW) {
      throw new BadRequestException('Task is not currently in review.');
    }

    const review = await this.resolvePendingReview(taskId, reviewId);

    // Anti-Self-Review
    if (actorUserType !== 'SUPER_ADMIN') {
      if (task.assigneeId === actorUserId || review.submitterId === actorUserId) {
        throw new ForbiddenException(
          'Anti-self-approval violation: You cannot reject your own submitted task.',
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Update review record
      const updatedReview = await tx.taskReview.update({
        where: { id: review.id },
        data: {
          reviewerId: actorUserId,
          outcome: TaskReviewOutcome.REJECTED,
          feedback: dto.feedback,
          reviewedAt: new Date(),
        },
      });

      // 2. Set task to REOPENED (or leave as is if specified)
      const nextStatus = dto.reopenTask !== false ? TaskStatus.REOPENED : task.status;
      if (nextStatus !== task.status) {
        await tx.task.update({
          where: { id: taskId },
          data: { status: nextStatus },
        });

        await tx.taskStatusHistory.create({
          data: {
            taskId,
            previousStatus: TaskStatus.IN_REVIEW,
            newStatus: nextStatus,
            changedById: actorUserId,
            comment: `Review rejected: ${dto.feedback}`,
          },
        });
      }

      // 3. Record activity log
      await tx.taskActivityLog.create({
        data: {
          taskId,
          performedBy: actorUserId,
          action: 'TASK_REVIEW_REJECTED',
          metadata: {
            reviewId: review.id,
            roundNumber: review.roundNumber,
            feedback: dto.feedback,
            reopened: nextStatus === TaskStatus.REOPENED,
          },
        },
      });

      return {
        success: true,
        message: 'Task review rejected.',
        data: {
          taskId,
          status: nextStatus,
          review: updatedReview,
        },
      };
    });
  }

  async resolvePendingReview(taskId: string, reviewId?: string) {
    if (reviewId) {
      const review = await this.prisma.taskReview.findFirst({
        where: { id: reviewId, taskId },
      });
      if (!review) throw new NotFoundException(`Review ${reviewId} not found on task.`);
      if (review.outcome !== TaskReviewOutcome.PENDING) {
        throw new BadRequestException(`Review ${reviewId} has already been resolved.`);
      }
      return review;
    }

    const review = await this.prisma.taskReview.findFirst({
      where: { taskId, outcome: TaskReviewOutcome.PENDING },
      orderBy: { roundNumber: 'desc' },
    });

    if (!review) {
      throw new NotFoundException('No pending review found for this task.');
    }

    return review;
  }
}
