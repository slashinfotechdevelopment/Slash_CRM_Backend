import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { UserScopeService } from '../../users/services/user-scope.service';
import { buildTaskVisibilityWhere, resolveActorTaskContext } from '../utils/task-visibility.util';
import { getKolkataDateString, IST_OFFSET_MS, parseKolkataDateToUtc } from '../utils/task-time.util';
import { DataScope, TaskStatus } from '../../../generated/prisma/enums';
import { Prisma } from '../../../generated/prisma/client';
import { QueryEmployeePerformanceReportDto } from '../dto/query-employee-performance-report.dto';
import { OverdueSortBy, QueryOverdueTasksReportDto, ReportSortOrder } from '../dto/query-overdue-tasks-report.dto';
import { TaskCompletionMetricsService } from './task-completion-metrics.service';

@Injectable()
export class TaskPerformanceReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UserScopeService,
    private readonly completionMetrics: TaskCompletionMetricsService,
  ) {}

  /**
   * 6. Employee Task Performance Report (GET /api/tasks/reports/employee-performance)
   */
  async getEmployeePerformanceReport(
    actorUserId: string,
    actorUserType: string,
    query: QueryEmployeePerformanceReportDto,
  ) {
    if (actorUserType === 'CLIENT') {
      throw new ForbiddenException('Client accounts cannot access employee performance reports.');
    }

    const actorContext = await resolveActorTaskContext(
      this.prisma,
      this.usersService,
      actorUserId,
      actorUserType,
      'reports.view',
    );

    if (actorContext.effectiveDataScope === DataScope.OWN) {
      throw new ForbiddenException(
        'Performance reports require departmental or administrative scope.',
      );
    }

    const userWhere: Prisma.UserWhereInput = {
      deletedAt: null,
      userType: { code: 'EMPLOYEE' },
    };

    if (actorContext.effectiveDataScope === DataScope.DEPARTMENT) {
      userWhere.departments = { some: { departmentId: { in: actorContext.departmentIds } } };
    }

    if (query.departmentId) {
      if (
        actorContext.effectiveDataScope === DataScope.DEPARTMENT &&
        !actorContext.departmentIds.includes(query.departmentId)
      ) {
        throw new ForbiddenException('Access denied to specified department.');
      }
      userWhere.departments = { some: { departmentId: query.departmentId } };
    }

    if (query.employeeId) {
      userWhere.id = query.employeeId;
    }

    const totalUsers = await this.prisma.user.count({ where: userWhere });
    const page = query.page || 1;
    const limit = query.limit || 20;
    const totalPages = Math.ceil(totalUsers / limit) || 1;

    const users = await this.prisma.user.findMany({
      where: userWhere,
      select: {
        id: true,
        userCode: true,
        name: true,
        email: true,
        departments: { include: { department: true } },
      },
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { name: 'asc' },
    });

    const now = new Date();
    const todayStartUtc = parseKolkataDateToUtc(getKolkataDateString(now));

    let rangeStartUtc: Date | undefined;
    let rangeEndUtc: Date | undefined;
    if (query.startDate) {
      rangeStartUtc = new Date(parseKolkataDateToUtc(query.startDate).getTime() - IST_OFFSET_MS);
    }
    if (query.endDate) {
      rangeEndUtc = new Date(
        parseKolkataDateToUtc(query.endDate).getTime() + 24 * 60 * 60 * 1000 - IST_OFFSET_MS,
      );
    }

    const results = [];
    for (const emp of users) {
      const baseTaskWhere: Prisma.TaskWhereInput = {
        assigneeId: emp.id,
        deletedAt: null,
      };

      const metrics = await this.completionMetrics.calculateCompletionMetrics(
        baseTaskWhere,
        query.startDate,
        query.endDate,
      );

      const assignedTaskCount =
        query.startDate || query.endDate
          ? metrics.denominator
          : await this.prisma.task.count({ where: baseTaskWhere });

      const completedTaskCount = metrics.numerator;
      const completionPercentage = metrics.completionPercentage;

      const pendingTaskCount =
        query.startDate || query.endDate
          ? Math.max(0, metrics.denominator - metrics.numerator)
          : await this.prisma.task.count({
              where: {
                ...baseTaskWhere,
                status: { notIn: [TaskStatus.COMPLETED, TaskStatus.CANCELLED] },
              },
            });

      const overdueTaskCount = await this.prisma.task.count({
        where: {
          ...baseTaskWhere,
          dueDate: { lt: todayStartUtc },
          status: { notIn: [TaskStatus.COMPLETED, TaskStatus.CANCELLED] },
        },
      });

      const tasksAwaitingReview = await this.prisma.task.count({
        where: {
          ...baseTaskWhere,
          status: TaskStatus.IN_REVIEW,
        },
      });

      // Tracked working hours for employee
      const empTimeAgg = await this.prisma.taskTimeEntry.aggregate({
        where: {
          userId: emp.id,
          isSuperseded: false,
          ...(rangeStartUtc || rangeEndUtc
            ? {
                AND: [
                  ...(rangeStartUtc
                    ? [{ OR: [{ endedAt: { gte: rangeStartUtc } }, { endedAt: null }] }]
                    : []),
                  ...(rangeEndUtc ? [{ startedAt: { lt: rangeEndUtc } }] : []),
                ],
              }
            : {}),
        },
        _sum: { durationSeconds: true },
      });
      const totalSeconds = empTimeAgg._sum.durationSeconds || 0;
      const totalTrackedHours = Number((totalSeconds / 3600).toFixed(2));

      results.push({
        employee: {
          id: emp.id,
          userCode: emp.userCode,
          name: emp.name,
          email: emp.email,
          departments: emp.departments.map((d) => d.department.name),
        },
        assignedTaskCount,
        completedTaskCount,
        pendingTaskCount,
        overdueTaskCount,
        tasksAwaitingReview,
        completionPercentage,
        totalTrackedHours,
      });
    }

    return {
      success: true,
      message: 'Employee performance report retrieved successfully.',
      data: results,
      pagination: {
        page,
        limit,
        totalItems: totalUsers,
        totalPages,
      },
    };
  }

  /**
   * 7. Overdue Tasks Report (GET /api/tasks/reports/overdue)
   */
  async getOverdueTasksReport(
    actorUserId: string,
    actorUserType: string,
    query: QueryOverdueTasksReportDto,
  ) {
    if (actorUserType === 'CLIENT') {
      throw new ForbiddenException('Client accounts cannot access overdue task reports.');
    }

    const actorContext = await resolveActorTaskContext(
      this.prisma,
      this.usersService,
      actorUserId,
      actorUserType,
      'reports.view',
    );

    if (
      query.departmentId &&
      actorContext.effectiveDataScope === DataScope.DEPARTMENT &&
      !actorContext.departmentIds.includes(query.departmentId)
    ) {
      throw new ForbiddenException('Access denied to specified department.');
    }

    if (
      query.assigneeId &&
      actorContext.effectiveDataScope === DataScope.OWN &&
      query.assigneeId !== actorUserId
    ) {
      throw new ForbiddenException('You can only view overdue reports for your own tasks.');
    }

    const visibilityWhere = buildTaskVisibilityWhere(actorContext);
    const now = new Date();
    const todayStartUtc = parseKolkataDateToUtc(getKolkataDateString(now));

    const filterAnd: Prisma.TaskWhereInput[] = [
      visibilityWhere,
      { dueDate: { lt: todayStartUtc } },
      { status: { notIn: [TaskStatus.COMPLETED, TaskStatus.CANCELLED] } },
    ];

    if (query.departmentId) filterAnd.push({ departmentId: query.departmentId });
    if (query.assigneeId) filterAnd.push({ assigneeId: query.assigneeId });
    if (query.priority) filterAnd.push({ priority: query.priority });

    const where: Prisma.TaskWhereInput = { AND: filterAnd };

    const totalItems = await this.prisma.task.count({ where });
    const page = query.page || 1;
    const limit = query.limit || 20;
    const totalPages = Math.ceil(totalItems / limit) || 1;

    let orderBy: Prisma.TaskOrderByWithRelationInput = { dueDate: 'asc' };
    const sortDirection = query.sortOrder === ReportSortOrder.DESC ? 'desc' : 'asc';
    if (query.sortBy === OverdueSortBy.PRIORITY) {
      orderBy = { priority: sortDirection };
    } else if (query.sortBy === OverdueSortBy.CREATED_AT) {
      orderBy = { createdAt: sortDirection };
    } else if (query.sortBy === OverdueSortBy.TITLE) {
      orderBy = { title: sortDirection };
    } else {
      orderBy = { dueDate: sortDirection };
    }

    const tasks = await this.prisma.task.findMany({
      where,
      include: {
        assignee: { select: { id: true, userCode: true, name: true, email: true } },
        createdByUser: { select: { id: true, userCode: true, name: true, email: true } },
        department: { select: { id: true, code: true, name: true } },
      },
      skip: (page - 1) * limit,
      take: limit,
      orderBy,
    });

    const items = tasks.map((task) => {
      const daysOverdue = task.dueDate
        ? Math.max(
            1,
            Math.floor((todayStartUtc.getTime() - task.dueDate.getTime()) / (1000 * 60 * 60 * 24)),
          )
        : 0;

      return {
        id: task.id,
        taskCode: task.taskCode,
        title: task.title,
        priority: task.priority,
        currentStatus: task.status,
        dueDate: task.dueDate,
        daysOverdue,
        assignee: task.assignee
          ? { id: task.assignee.id, userCode: task.assignee.userCode, name: task.assignee.name }
          : null,
        creator: {
          id: task.createdByUser.id,
          userCode: task.createdByUser.userCode,
          name: task.createdByUser.name,
        },
        department: {
          id: task.department.id,
          code: task.department.code,
          name: task.department.name,
        },
      };
    });

    return {
      success: true,
      message: 'Overdue tasks report retrieved successfully.',
      data: items,
      pagination: {
        page,
        limit,
        totalItems,
        totalPages,
      },
    };
  }
}
