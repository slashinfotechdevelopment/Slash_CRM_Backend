import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { TaskPauseReason, TaskReviewOutcome, TaskStatus } from '../../../generated/prisma/client';
import { SubmitTaskDto } from '../dto/submit-task.dto';
import { PrismaService } from '../../../database/prisma.service';
import { TaskTimerAutoPauseService } from './task-timer-auto-pause.service';
import { TaskWorkflowAccessService } from './task-workflow-access.service';

@Injectable()
export class TaskReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly taskTimerAutoPauseService: TaskTimerAutoPauseService,
    private readonly taskWorkflowAccessService: TaskWorkflowAccessService,
  ) {}

  /**
   * Submits an assigned task for review.
   */
  async submitTaskForReview(taskId: string, actorUserId: string, actorUserType: string, dto: SubmitTaskDto) {
    const task = await this.taskWorkflowAccessService.assertTaskVisible(taskId, actorUserId, actorUserType, 'tasks.submit');

    if (!task.assigneeId) {
      throw new BadRequestException('Cannot submit an unassigned draft task for review.');
    }

    if (task.assigneeId !== actorUserId && actorUserType !== 'SUPER_ADMIN') {
      throw new ForbiddenException('You can only submit tasks assigned to you.');
    }

    if (
      task.status !== TaskStatus.IN_PROGRESS &&
      task.status !== TaskStatus.TODO &&
      task.status !== TaskStatus.ON_HOLD &&
      task.status !== TaskStatus.REOPENED
    ) {
      throw new BadRequestException(
        `Cannot submit task for review from status ${task.status}. Task must be in progress, on hold, or reopened.`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Auto-pause running timer if active for this employee
      if (task.assigneeId) {
        await this.taskTimerAutoPauseService.autoPauseRunningTask(
          task.assigneeId,
          TaskPauseReason.TASK_STATUS_CHANGE,
          'Task submitted for review',
          tx,
        );
      }

      // 2. Determine review round number
      const lastReview = await tx.taskReview.findFirst({
        where: { taskId },
        orderBy: { roundNumber: 'desc' },
      });
      const nextRound = lastReview ? lastReview.roundNumber + 1 : 1;

      // 3. Create review record
      const review = await tx.taskReview.create({
        data: {
          taskId,
          roundNumber: nextRound,
          submitterId: actorUserId,
          outcome: TaskReviewOutcome.PENDING,
          submissionNotes: dto.notes || null,
        },
      });

      // 4. Update task status to IN_REVIEW
      const previousStatus = task.status;
      await tx.task.update({
        where: { id: taskId },
        data: { status: TaskStatus.IN_REVIEW },
      });

      // 5. Record status history
      await tx.taskStatusHistory.create({
        data: {
          taskId,
          previousStatus,
          newStatus: TaskStatus.IN_REVIEW,
          changedById: actorUserId,
          comment: dto.notes || `Submitted for review (Round ${nextRound})`,
        },
      });

      // 6. Record activity log
      await tx.taskActivityLog.create({
        data: {
          taskId,
          performedBy: actorUserId,
          action: 'TASK_SUBMITTED_FOR_REVIEW',
          metadata: {
            roundNumber: nextRound,
            reviewId: review.id,
            notes: dto.notes || null,
          },
        },
      });

      // 7. Associate submission attachments if provided
      if (dto.attachmentIds && dto.attachmentIds.length > 0) {
        for (const mediaId of dto.attachmentIds) {
          const media = await tx.media.findUnique({ where: { id: mediaId } });
          if (media && !media.deletedAt) {
            await tx.mediaAttachment.create({
              data: {
                mediaId,
                entityType: 'TASK',
                entityId: taskId,
                collection: 'submission',
              },
            });
          }
        }
      }

      return {
        success: true,
        message: `Task successfully submitted for review (Round ${nextRound}).`,
        data: {
          taskId,
          status: TaskStatus.IN_REVIEW,
          reviewId: review.id,
          roundNumber: nextRound,
        },
      };
    });
  }

  /**
   * Retrieves review history for a task.
   */
  async listTaskReviews(taskId: string, actorUserId: string, actorUserType: string) {
    await this.taskWorkflowAccessService.assertTaskVisible(taskId, actorUserId, actorUserType, 'tasks.view');

    const reviews = await this.prisma.taskReview.findMany({
      where: { taskId },
      orderBy: { roundNumber: 'asc' },
      include: {
        reviewer: { select: { id: true, userCode: true, name: true, email: true } },
        submitter: { select: { id: true, userCode: true, name: true, email: true } },
      },
    });

    return {
      success: true,
      message: 'Task review history retrieved successfully.',
      data: reviews,
    };
  }
}
