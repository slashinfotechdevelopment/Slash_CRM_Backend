import { BadRequestException, ForbiddenException, NotFoundException, Injectable, Optional } from '@nestjs/common';
import { buildTaskVisibilityWhere } from '../utils/task-visibility.util';
import { TaskStatus } from '../../../generated/prisma/client';
import { TrainingWorkContextService } from '../../training/services/training-work-context.service';
import { PrismaService } from '../../../database/prisma.service';
import { TaskRecordAccessService } from './task-record-access.service';

@Injectable()
export class TaskWorkflowAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly taskRecordAccessService: TaskRecordAccessService,
    @Optional() private readonly training?: TrainingWorkContextService,
  ) {}

  /**
   * Validates backend task status transitions.
   */
  validateStatusTransition(currentStatus: TaskStatus, targetStatus: TaskStatus, actorUserType: string, isAssignee: boolean, hasApprovePermission: boolean, hasInstallationApproval = false): void {
    if (currentStatus === targetStatus) return;

    const hasOverride = actorUserType === 'SUPER_ADMIN' || hasInstallationApproval;

    if (currentStatus === TaskStatus.CANCELLED) {
      if (!hasOverride) {
        throw new BadRequestException('Cannot modify or transition a cancelled task.');
      }
      return;
    }

    if (currentStatus === TaskStatus.COMPLETED) {
      if (hasOverride || hasApprovePermission) {
        if (targetStatus === TaskStatus.REOPENED || targetStatus === TaskStatus.CANCELLED) {
          return;
        }
      }
      throw new BadRequestException('Completed tasks cannot transition to ' + targetStatus);
    }

    switch (currentStatus) {
      case TaskStatus.TODO:
        if (
          targetStatus === TaskStatus.IN_PROGRESS ||
          targetStatus === TaskStatus.IN_REVIEW ||
          targetStatus === TaskStatus.CANCELLED ||
          (hasOverride && (targetStatus === TaskStatus.ON_HOLD || targetStatus === TaskStatus.COMPLETED))
        ) {
          return;
        }
        throw new BadRequestException(`Cannot transition task from TODO directly to ${targetStatus}`);

      case TaskStatus.IN_PROGRESS:
        if (
          targetStatus === TaskStatus.ON_HOLD ||
          targetStatus === TaskStatus.IN_REVIEW ||
          targetStatus === TaskStatus.CANCELLED
        ) {
          return;
        }
        if (targetStatus === TaskStatus.COMPLETED) {
          if (hasOverride) return;
          if (hasApprovePermission && !isAssignee) return;
          throw new ForbiddenException(
            'Employees cannot directly complete tasks without submission and reviewer approval.',
          );
        }
        throw new BadRequestException(`Cannot transition task from IN_PROGRESS directly to ${targetStatus}`);

      case TaskStatus.ON_HOLD:
        if (
          targetStatus === TaskStatus.IN_PROGRESS ||
          targetStatus === TaskStatus.IN_REVIEW ||
          targetStatus === TaskStatus.CANCELLED ||
          (hasOverride && (targetStatus === TaskStatus.COMPLETED || targetStatus === TaskStatus.REOPENED))
        ) {
          return;
        }
        throw new BadRequestException(`Cannot transition task from ON_HOLD directly to ${targetStatus}`);

      case TaskStatus.IN_REVIEW:
        if (targetStatus === TaskStatus.CANCELLED) return;
        if (targetStatus === TaskStatus.COMPLETED) {
          if (hasOverride || (hasApprovePermission && !isAssignee)) return;
          throw new ForbiddenException(
            'Anti-self-approval: An assignee cannot approve their own work into COMPLETED.',
          );
        }
        if (targetStatus === TaskStatus.REOPENED) {
          if (hasOverride || (hasApprovePermission && !isAssignee)) return;
          throw new ForbiddenException('Assignees cannot request changes on their own review.');
        }
        throw new BadRequestException(
          `Cannot transition task from IN_REVIEW directly to ${targetStatus}. Must go through review approval or request-changes.`,
        );

      case TaskStatus.REOPENED:
        if (
          targetStatus === TaskStatus.IN_PROGRESS ||
          targetStatus === TaskStatus.IN_REVIEW ||
          targetStatus === TaskStatus.CANCELLED ||
          (hasOverride && (targetStatus === TaskStatus.COMPLETED || targetStatus === TaskStatus.ON_HOLD))
        ) {
          return;
        }
        throw new BadRequestException(`Cannot transition task from REOPENED directly to ${targetStatus}`);

      default:
        throw new BadRequestException(`Unsupported transition from ${currentStatus} to ${targetStatus}`);
    }
  }

  /**
   * Asserts task exists and is visible to actor.
   */
  async assertTaskVisible(taskId: string, actorUserId: string, actorUserType: string, permissionCode: string) {
    if (!['EMPLOYEE', 'SUPER_ADMIN'].includes(actorUserType)) {
      throw new ForbiddenException('Client users cannot access internal tasks.');
    }

    const actorContext = await this.taskRecordAccessService.buildActorContext(actorUserId, actorUserType, permissionCode);
    const visibilityWhere = buildTaskVisibilityWhere(actorContext);
    const training = await this.training?.taskVisibility(this.prisma, { sub: actorUserId, userType: actorUserType });

    const task = await this.prisma.task.findFirst({
      where: {
        id: taskId,
        AND: [visibilityWhere, ...(training ? [training] : [])],
      },
      include: {
        assignee: { select: { id: true, userCode: true, name: true, email: true } },
        createdByUser: { select: { id: true, userCode: true, name: true, email: true } },
      },
    });

    if (!task) {
      throw new NotFoundException('Task not found.');
    }

    if (task.deletedAt) {
      throw new BadRequestException('Cannot operate on a deleted task.');
    }

    return task;
  }
}
