import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { TaskRecordAccessService } from './task-record-access.service';
import { buildTaskVisibilityWhere } from '../utils/task-visibility.util';

@Injectable()
export class TaskTimerAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly taskRecordAccessService: TaskRecordAccessService,
  ) {}

  /**
   * Verifies that the actor has permissions and data scope to view the task.
   */
  async verifyTaskViewAccess(
    taskId: string,
    actorUserId: string,
    actorUserType: string,
  ) {
    const actorContext = await this.taskRecordAccessService.buildActorContext(
      actorUserId,
      actorUserType,
      'tasks.view',
    );

    const visibilityWhere = buildTaskVisibilityWhere(actorContext);

    const task = await this.prisma.task.findFirst({
      where: {
        AND: [{ id: taskId, deletedAt: null }, visibilityWhere],
      },
      include: {
        assignee: { select: { id: true, name: true, userType: { select: { code: true } } } },
        createdByUser: { select: { id: true, name: true } },
        department: { select: { id: true, name: true } },
      },
    });

    if (!task) {
      throw new NotFoundException('Task not found.');
    }

    return task;
  }

  /**
   * Verifies that the actor is authorized to work on the task.
   * Mandate:
   * - Unassigned draft tasks cannot be played.
   * - Tasks can only be operated by their assigned employee.
   */
  async verifyTaskWorkerAccess(
    taskId: string,
    actorUserId: string,
    actorUserType: string,
  ) {
    const task = await this.verifyTaskViewAccess(taskId, actorUserId, actorUserType);

    if (!task.assigneeId) {
      throw new BadRequestException(
        'Cannot operate timer on an unassigned task. Please assign the task first.',
      );
    }

    if (task.assigneeId !== actorUserId) {
      throw new ForbiddenException(
        'You can only operate the timer on tasks assigned to you.',
      );
    }

    return task;
  }
}
