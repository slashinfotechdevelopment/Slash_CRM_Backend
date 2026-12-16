import { ForbiddenException, NotFoundException, Injectable, Optional } from '@nestjs/common';
import { QueryTasksDto, TaskSortBy, SortOrder } from '../dto/query-tasks.dto';
import { QueryMyTasksDto } from '../dto/query-my-tasks.dto';
import { buildTaskVisibilityWhere } from '../utils/task-visibility.util';
import { Prisma, TaskStatus } from '../../../generated/prisma/client';
import { parseCalendarDate } from '../utils/task-calendar-date.util';
import { contextProvided, TaskExecutionService } from '../../projects/services/task-execution.service';
import { PrismaService } from '../../../database/prisma.service';
import { TaskRecordAccessService } from './task-record-access.service';

@Injectable()
export class TaskReadService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly taskRecordAccessService: TaskRecordAccessService,
    @Optional() private readonly execution?: TaskExecutionService,
  ) {}

  /**
   * Lists tasks matching filters, pagination, and RBAC visibility.
   */
  async findTasks(actorUserId: string, actorUserType: string, query: QueryTasksDto) {
    if (!['EMPLOYEE', 'SUPER_ADMIN'].includes(actorUserType)) {
      throw new ForbiddenException('Client users cannot access internal tasks.');
    }

    const actorContext = await this.taskRecordAccessService.buildActorContext(
      actorUserId,
      actorUserType,
      'tasks.view',
    );
    const visibilityWhere = buildTaskVisibilityWhere(actorContext);

    const filterAnd: Prisma.TaskWhereInput[] = [visibilityWhere];
    const actor = { sub: actorUserId, userType: actorUserType };
    if (this.execution) filterAnd.push(await this.execution.training.taskVisibility(this.prisma, actor));
    if (this.execution && contextProvided(query)) filterAnd.push(await this.execution.filter(this.prisma, actor, query));

    if (query.search) {
      const search = query.search.trim();
      filterAnd.push({
        OR: [
          { taskCode: { contains: search } },
          { title: { contains: search } },
          { description: { contains: search } },
          { trainingBatch: { name: { contains: search } } },
          { trainingBatch: { code: { contains: search } } },
        ],
      });
    }

    if (query.status) {
      filterAnd.push({ status: query.status });
    }

    if (query.priority) {
      filterAnd.push({ priority: query.priority });
    }

    if (query.category) {
      filterAnd.push({ category: query.category });
    }

    if (query.assigneeId) {
      filterAnd.push({ assigneeId: query.assigneeId });
    }

    if (query.createdById) {
      filterAnd.push({ createdById: query.createdById });
    }

    if (query.departmentId) {
      filterAnd.push({ departmentId: query.departmentId });
    }

    if (query.startDateFrom || query.startDateTo) {
      const startDateFilter: Prisma.DateTimeFilter = {};
      if (query.startDateFrom) startDateFilter.gte = parseCalendarDate(query.startDateFrom);
      if (query.startDateTo) startDateFilter.lte = parseCalendarDate(query.startDateTo);
      filterAnd.push({ startDate: startDateFilter });
    }

    if (query.dueDateFrom || query.dueDateTo) {
      const dueDateFilter: Prisma.DateTimeNullableFilter = {};
      if (query.dueDateFrom) dueDateFilter.gte = parseCalendarDate(query.dueDateFrom);
      if (query.dueDateTo) dueDateFilter.lte = parseCalendarDate(query.dueDateTo);
      filterAnd.push({ dueDate: dueDateFilter });
    }

    if (query.isOverdue) {
      const now = new Date();
      const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
      filterAnd.push({
        dueDate: { lt: today },
        status: { notIn: [TaskStatus.COMPLETED, TaskStatus.CANCELLED] },
      });
    }

    const where: Prisma.TaskWhereInput = { AND: filterAnd };

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const sortBy = query.sortBy || TaskSortBy.CREATED_AT;
    const sortOrder = query.sortOrder || SortOrder.DESC;
    const orderBy: Prisma.TaskOrderByWithRelationInput = { [sortBy]: sortOrder };

    const [tasks, total] = await Promise.all([
      this.prisma.task.findMany({
        where,
        skip,
        take: limit,
        orderBy,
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
      }),
      this.prisma.task.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      success: true,
      message: 'Tasks retrieved successfully',
      data: await this.execution?.labels(this.prisma, actor, tasks) ?? tasks,
      meta: {
        total,
        page,
        limit,
        totalPages,
      },
    };
  }

  /**
   * Retrieves the current user's personal assigned tasks.
   */
  async findMyTasks(actorUserId: string, actorUserType: string, query: QueryMyTasksDto) {
    if (!['EMPLOYEE', 'SUPER_ADMIN'].includes(actorUserType)) {
      throw new ForbiddenException('Client users cannot access internal tasks.');
    }

    const filterAnd: Prisma.TaskWhereInput[] = [
      {
        deletedAt: null,
        OR: [
          { assigneeId: actorUserId },
          { createdById: actorUserId, assigneeId: null },
        ],
      },
    ];

    const actor = { sub: actorUserId, userType: actorUserType };
    if (this.execution) filterAnd.push(await this.execution.training.taskVisibility(this.prisma, actor));
    if (this.execution && contextProvided(query)) filterAnd.push(await this.execution.filter(this.prisma, actor, query));
    if (query.search) {
      const search = query.search.trim();
      filterAnd.push({ OR: [{ taskCode: { contains: search } }, { title: { contains: search } },
        { description: { contains: search } }, { trainingBatch: { name: { contains: search } } },
        { trainingBatch: { code: { contains: search } } }] });
    }

    if (query.status) filterAnd.push({ status: query.status });
    if (query.priority) filterAnd.push({ priority: query.priority });
    if (query.category) filterAnd.push({ category: query.category });

    if (query.isOverdue) {
      const now = new Date();
      const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
      filterAnd.push({
        dueDate: { lt: today },
        status: { notIn: [TaskStatus.COMPLETED, TaskStatus.CANCELLED] },
      });
    }

    const where: Prisma.TaskWhereInput = { AND: filterAnd };

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const sortBy = query.sortBy || TaskSortBy.CREATED_AT;
    const sortOrder = query.sortOrder || SortOrder.DESC;
    const orderBy: Prisma.TaskOrderByWithRelationInput = { [sortBy]: sortOrder };

    const [tasks, total] = await Promise.all([
      this.prisma.task.findMany({
        where,
        skip,
        take: limit,
        orderBy,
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
      }),
      this.prisma.task.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      success: true,
      message: 'Tasks retrieved successfully',
      data: await this.execution?.labels(this.prisma, actor, tasks) ?? tasks,
      meta: {
        total,
        page,
        limit,
        totalPages,
      },
    };
  }

  /**
   * Retrieves single task details with visibility enforcement.
   */
  async findTaskById(taskId: string, actorUserId: string, actorUserType: string, internal = false) {
    if (!['EMPLOYEE', 'SUPER_ADMIN'].includes(actorUserType)) {
      throw new ForbiddenException('Client users cannot access internal tasks.');
    }

    const actorContext = await this.taskRecordAccessService.buildActorContext(
      actorUserId,
      actorUserType,
      'tasks.view',
    );
    const visibilityWhere = buildTaskVisibilityWhere(actorContext);

    const task = await this.prisma.task.findFirst({
      where: {
        id: taskId,
        AND: [visibilityWhere, ...(this.execution ? [await this.execution.training.taskVisibility(this.prisma,
          { sub: actorUserId, userType: actorUserType })] : [])],
      },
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
        assignmentHistory: {
          orderBy: { assignedAt: 'desc' },
          take: 10,
          include: {
            previousAssignee: { select: { id: true, userCode: true, name: true } },
            newAssignee: { select: { id: true, userCode: true, name: true } },
            assignedByUser: { select: { id: true, userCode: true, name: true } },
          },
        },
        statusHistory: {
          orderBy: { createdAt: 'desc' },
          take: 10,
          include: {
            changedByUser: { select: { id: true, userCode: true, name: true } },
          },
        },
      },
    });

    if (!task) {
      throw new NotFoundException('Task not found.');
    }

    if (!internal && this.execution && (task.projectId || task.batchId)) {
      const [projected] = await this.execution.labels(this.prisma, { sub: actorUserId, userType: actorUserType }, [task]);
      return projected;
    }
    return task;
  }

  /**
   * Retrieves complete audit, assignment, and status history for a task.
   */
  async getTaskHistory(taskId: string, actorUserId: string, actorUserType: string) {
    // Assert task exists and is visible
    await this.findTaskById(taskId, actorUserId, actorUserType);

    const [assignmentHistory, statusHistory, activityLogs] = await Promise.all([
      this.prisma.taskAssignmentHistory.findMany({
        where: { taskId },
        orderBy: { assignedAt: 'desc' },
        include: {
          previousAssignee: { select: { id: true, userCode: true, name: true, email: true } },
          newAssignee: { select: { id: true, userCode: true, name: true, email: true } },
          assignedByUser: { select: { id: true, userCode: true, name: true, email: true } },
        },
      }),
      this.prisma.taskStatusHistory.findMany({
        where: { taskId },
        orderBy: { createdAt: 'desc' },
        include: {
          changedByUser: { select: { id: true, userCode: true, name: true, email: true } },
        },
      }),
      this.prisma.taskActivityLog.findMany({
        where: { taskId },
        orderBy: { createdAt: 'desc' },
        include: {
          actor: { select: { id: true, userCode: true, name: true, email: true } },
        },
      }),
    ]);

    return {
      taskId,
      assignmentHistory,
      statusHistory,
      activityLogs,
    };
  }
}
