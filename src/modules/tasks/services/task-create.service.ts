import { BadRequestException, ForbiddenException, Injectable, Optional } from '@nestjs/common';
import { CreateTaskDto } from '../dto/create-task.dto';
import { Prisma, RecordStatus, TaskPriority, TaskStatus, type Task } from '../../../generated/prisma/client';
import { parseCalendarDate } from '../utils/task-calendar-date.util';
import { TaskExecutionService } from '../../projects/services/task-execution.service';
import { PrismaService } from '../../../database/prisma.service';
import { TaskCodeService } from './task-code.service';
import { TaskRecordAccessService } from './task-record-access.service';

@Injectable()
export class TaskCreateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly taskCodeService: TaskCodeService,
    private readonly taskRecordAccessService: TaskRecordAccessService,
    @Optional() private readonly execution?: TaskExecutionService,
  ) {}

  /**
   * Creates a new task atomically.
   */
  async createTask(actorUserId: string, actorUserType: string, dto: CreateTaskDto, afterCreate?: (tx: Prisma.TransactionClient, task: Task) => Promise<void>) {
    if (!['EMPLOYEE', 'SUPER_ADMIN'].includes(actorUserType)) {
      throw new ForbiddenException('Client users cannot create internal tasks.');
    }

    // Determine assignee (supports single assigneeId or multi-member assigneeIds)
    const assigneeList: string[] =
      Array.isArray(dto.assigneeIds) && dto.assigneeIds.length > 0
        ? [...new Set(dto.assigneeIds.map((id) => id.trim()))]
        : dto.assigneeId
          ? [dto.assigneeId.trim()]
          : [];

    if (afterCreate && assigneeList.length > 1) throw new BadRequestException('Choose one assignee for this task.');

    if (dto.workType && dto.workType !== 'INTERNAL' && assigneeList.length > 1)
      throw new BadRequestException('Choose a single assignee for this execution Task.');

    let targetAssigneeId: string | null = null;
    let targetDepartmentId: string;

    if (assigneeList.length > 0) {
      targetAssigneeId = assigneeList[0];

      if (targetAssigneeId !== actorUserId) {
        // Assigning to someone else requires tasks.assign permission (unless SUPER_ADMIN)
        if (actorUserType !== 'SUPER_ADMIN') {
          const canAssign = await this.taskRecordAccessService.checkUserPermission(actorUserId, 'tasks.assign');
          if (!canAssign) {
            throw new ForbiddenException(
              'You do not have permission to assign tasks to other employees.',
            );
          }
        }

        // Validate target assignee exists, is active, not deleted, and is an employee/admin
        const targetUser = await this.prisma.user.findUnique({
          where: { id: targetAssigneeId },
          include: { userType: true },
        });

        if (!targetUser || targetUser.deletedAt || targetUser.status !== RecordStatus.ACTIVE) {
          throw new BadRequestException('Target assignee user is invalid or inactive.');
        }

        if ((!targetUser.userType || !['EMPLOYEE', 'SUPER_ADMIN'].includes(targetUser.userType.code))) {
          throw new BadRequestException('Tasks must be assigned to an active internal account.');
        }

        if (actorUserType === 'EMPLOYEE' && targetUser.userType.code !== 'EMPLOYEE') {
          throw new ForbiddenException('Employees cannot assign tasks to the protected Super Admin.');
        }

        targetDepartmentId = await this.taskRecordAccessService.resolveUserDepartment(targetAssigneeId);
      } else {
        // Self-assignment
        targetDepartmentId = await this.taskRecordAccessService.resolveUserDepartment(actorUserId);
      }
    } else {
      // If omitted, self-created task defaults to creator for Employees
      if (actorUserType === 'EMPLOYEE') {
        targetAssigneeId = actorUserId;
        targetDepartmentId = await this.taskRecordAccessService.resolveUserDepartment(actorUserId);
      } else {
        // Admins can create unassigned drafts; department derives from creator
        targetAssigneeId = null;
        targetDepartmentId = await this.taskRecordAccessService.resolveUserDepartment(actorUserId);
      }
    }

    // Validate dates
    const startDate = parseCalendarDate(dto.startDate);
    let dueDate: Date | null = null;
    if (dto.dueDate) {
      dueDate = parseCalendarDate(dto.dueDate);
      if (dueDate < startDate) {
        throw new BadRequestException('dueDate cannot be earlier than startDate.');
      }
    }

    // Execute atomic creation transaction
    return this.prisma.$transaction(
      async (tx) => {
        const context = await this.execution?.create(tx, { sub: actorUserId, userType: actorUserType }, dto,
          targetAssigneeId, targetDepartmentId);
        const taskCode = await this.taskCodeService.generateNextCode(tx);

        const task = await tx.task.create({
          data: {
            taskCode,
            title: dto.title,
            description: dto.description,
            priority: dto.priority || TaskPriority.MEDIUM,
            status: TaskStatus.TODO,
            category: dto.category || 'GENERAL',
            progress: 0,
            startDate,
            startTime: dto.startTime ? dto.startTime.trim() : null,
            dueDate,
            endTime: dto.endTime ? dto.endTime.trim() : null,
            estimatedHours: dto.estimatedHours ? new Prisma.Decimal(dto.estimatedHours) : null,
            createdById: actorUserId,
            assigneeId: targetAssigneeId,
            assignedById: targetAssigneeId ? actorUserId : null,
            assignedAt: targetAssigneeId ? new Date() : null,
            departmentId: targetDepartmentId,
            ...context,
          },
        });

        // Record initial assignment history if assigned
        if (targetAssigneeId) {
          await tx.taskAssignmentHistory.create({
            data: {
              taskId: task.id,
              previousAssigneeId: null,
              newAssigneeId: targetAssigneeId,
              assignedById: actorUserId,
              reason: 'Initial task creation and assignment',
              assignedAt: new Date(),
            },
          });
        }

        // Record initial status history
        await tx.taskStatusHistory.create({
          data: {
            taskId: task.id,
            previousStatus: null,
            newStatus: TaskStatus.TODO,
            changedById: actorUserId,
            comment: 'Task created in backlog (TODO).',
          },
        });

        // Record activity log
        await tx.taskActivityLog.create({
          data: {
            taskId: task.id,
            performedBy: actorUserId,
            action: 'TASK_CREATED',
            metadata: {
              taskCode: task.taskCode,
              title: task.title,
              priority: task.priority,
              assigneeId: targetAssigneeId,
            },
          },
        });

        // Attach tags if provided
        if (dto.tags && dto.tags.length > 0) {
          for (const tagName of dto.tags) {
            const cleanName = tagName.trim().toLowerCase();
            if (cleanName) {
              const tag = await tx.taskTag.upsert({
                where: { name: cleanName },
                update: {},
                create: { name: cleanName },
              });
              await tx.taskTagMapping.create({
                data: {
                  taskId: task.id,
                  tagId: tag.id,
                },
              });
            }
          }
        }

        // If multi-assignee team task, create instances for remaining team members
        if (assigneeList.length > 1) {
          for (const memberId of assigneeList.slice(1)) {
            const memberDeptId = await this.taskRecordAccessService.resolveUserDepartment(memberId);
            const memberCode = await this.taskCodeService.generateNextCode(tx);
            const memberTask = await tx.task.create({
              data: {
                taskCode: memberCode,
                title: dto.title,
                description: dto.description,
                priority: dto.priority || TaskPriority.MEDIUM,
                status: TaskStatus.TODO,
                category: dto.category || 'GENERAL',
                progress: 0,
                startDate,
                startTime: dto.startTime ? dto.startTime.trim() : null,
                dueDate,
                endTime: dto.endTime ? dto.endTime.trim() : null,
                estimatedHours: dto.estimatedHours ? new Prisma.Decimal(dto.estimatedHours) : null,
                createdById: actorUserId,
                assigneeId: memberId,
                assignedById: actorUserId,
                assignedAt: new Date(),
                departmentId: memberDeptId,
              },
            });

            await tx.taskAssignmentHistory.create({
              data: {
                taskId: memberTask.id,
                previousAssigneeId: null,
                newAssigneeId: memberId,
                assignedById: actorUserId,
                reason: 'Team task multi-assignment',
                assignedAt: new Date(),
              },
            });

            await tx.taskStatusHistory.create({
              data: {
                taskId: memberTask.id,
                previousStatus: null,
                newStatus: TaskStatus.TODO,
                changedById: actorUserId,
                comment: 'Team task created in backlog (TODO).',
              },
            });

            if (dto.tags && dto.tags.length > 0) {
              for (const tagName of dto.tags) {
                const cleanName = tagName.trim().toLowerCase();
                if (cleanName) {
                  const tag = await tx.taskTag.upsert({
                    where: { name: cleanName },
                    update: {},
                    create: { name: cleanName },
                  });
                  await tx.taskTagMapping.create({
                    data: {
                      taskId: memberTask.id,
                      tagId: tag.id,
                    },
                  });
                }
              }
            }
          }
        }

        await afterCreate?.(tx, task);
        return tx.task.findUniqueOrThrow({
          where: { id: task.id },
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
  }
}
