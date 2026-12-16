import { TaskRecordAccessService } from './task-record-access.service';
import { BadRequestException, ForbiddenException, NotFoundException, Injectable } from '@nestjs/common';
import { CreateTaskCommentDto } from '../dto/create-task-comment.dto';
import { Prisma } from '../../../generated/prisma/client';
import { UpdateTaskCommentDto } from '../dto/update-task-comment.dto';
import { QueryTaskCommentsDto } from '../dto/query-task-comments.dto';
import { PrismaService } from '../../../database/prisma.service';
import { TaskWorkflowAccessService } from './task-workflow-access.service';

@Injectable()
export class TaskCommentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly taskWorkflowAccessService: TaskWorkflowAccessService,
    private readonly taskRecordAccessService: TaskRecordAccessService,
  ) {}

  /**
   * Adds a comment to a task.
   */
  async addComment(taskId: string, actorUserId: string, actorUserType: string, dto: CreateTaskCommentDto) {
    await this.taskWorkflowAccessService.assertTaskVisible(taskId, actorUserId, actorUserType, 'tasks.comment');

    if (!['EMPLOYEE', 'SUPER_ADMIN'].includes(actorUserType) && dto.isInternal) {
      throw new BadRequestException('Client accounts cannot post internal comments.');
    }

    if (dto.parentId) {
      const parent = await this.prisma.taskComment.findFirst({
        where: { id: dto.parentId, taskId, deletedAt: null },
      });
      if (!parent) {
        throw new NotFoundException('Parent comment not found or has been deleted.');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const comment = await tx.taskComment.create({
        data: {
          taskId,
          userId: actorUserId,
          parentId: dto.parentId || null,
          content: dto.content,
          isInternal: !!dto.isInternal,
        },
        include: {
          user: { select: { id: true, userCode: true, name: true, email: true } },
        },
      });

      await tx.taskActivityLog.create({
        data: {
          taskId,
          performedBy: actorUserId,
          action: 'TASK_COMMENT_ADDED',
          metadata: {
            commentId: comment.id,
            parentId: dto.parentId || null,
            isInternal: !!dto.isInternal,
          },
        },
      });

      return {
        success: true,
        message: 'Comment added successfully.',
        data: comment,
      };
    });
  }

  /**
   * Retrieves comments for a task.
   */
  async listComments(taskId: string, actorUserId: string, actorUserType: string, query: QueryTaskCommentsDto) {
    await this.taskWorkflowAccessService.assertTaskVisible(taskId, actorUserId, actorUserType, 'tasks.view');

    const filter: Prisma.TaskCommentWhereInput = {
      taskId,
      deletedAt: null,
    };

    if (!['EMPLOYEE', 'SUPER_ADMIN'].includes(actorUserType)) {
      filter.isInternal = false;
    }

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 50));
    const skip = (page - 1) * limit;

    const [comments, total] = await Promise.all([
      this.prisma.taskComment.findMany({
        where: filter,
        skip,
        take: limit,
        orderBy: { createdAt: 'asc' },
        include: {
          user: { select: { id: true, userCode: true, name: true } },
          _count: { select: { replies: true } },
        },
      }),
      this.prisma.taskComment.count({ where: filter }),
    ]);

    return {
      success: true,
      message: 'Task comments retrieved successfully.',
      data: comments,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Edits a comment. Only the author (or SUPER_ADMIN) can edit.
   */
  async updateComment(taskId: string, commentId: string, actorUserId: string, actorUserType: string, dto: UpdateTaskCommentDto) {
    await this.taskWorkflowAccessService.assertTaskVisible(taskId, actorUserId, actorUserType, 'tasks.comment');

    const comment = await this.prisma.taskComment.findFirst({
      where: { id: commentId, taskId, deletedAt: null },
    });

    if (!comment) {
      throw new NotFoundException('Comment not found.');
    }

    if (comment.userId !== actorUserId && actorUserType !== 'SUPER_ADMIN') {
      throw new ForbiddenException('You can only edit your own comments.');
    }

    const updated = await this.prisma.taskComment.update({
      where: { id: commentId },
      data: {
        content: dto.content,
        originalContent: comment.originalContent || comment.content,
        isEdited: true,
        editedAt: new Date(),
      },
      include: {
        user: { select: { id: true, userCode: true, name: true } },
      },
    });

    await this.prisma.taskActivityLog.create({
      data: {
        taskId,
        performedBy: actorUserId,
        action: 'TASK_COMMENT_UPDATED',
        metadata: { commentId },
      },
    });

    return {
      success: true,
      message: 'Comment updated successfully.',
      data: updated,
    };
  }

  /**
   * Soft-deletes a comment. Author or admin can delete.
   */
  async deleteComment(taskId: string, commentId: string, actorUserId: string, actorUserType: string) {
    await this.taskWorkflowAccessService.assertTaskVisible(taskId, actorUserId, actorUserType, 'tasks.comment');

    const comment = await this.prisma.taskComment.findFirst({
      where: { id: commentId, taskId, deletedAt: null },
    });

    if (!comment) {
      throw new NotFoundException('Comment not found.');
    }

    if (comment.userId !== actorUserId && actorUserType !== 'SUPER_ADMIN') {
      const canManage = await this.taskRecordAccessService.checkUserPermission(actorUserId, 'tasks.update');
      if (!canManage) {
        throw new ForbiddenException('You do not have permission to delete this comment.');
      }
    }

    await this.prisma.taskComment.update({
      where: { id: commentId },
      data: {
        deletedAt: new Date(),
        deletedById: actorUserId,
      },
    });

    await this.prisma.taskActivityLog.create({
      data: {
        taskId,
        performedBy: actorUserId,
        action: 'TASK_COMMENT_DELETED',
        metadata: { commentId },
      },
    });

    return {
      success: true,
      message: 'Comment deleted successfully.',
    };
  }
}
