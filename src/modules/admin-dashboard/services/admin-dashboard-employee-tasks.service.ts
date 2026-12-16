import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { calculateCompletionRate, computeIsOverdue, resolveAdminDateRange } from '../utils/admin-dashboard.util';
import { QueryDateRangeDto, QueryEmployeeTasksDto } from '../dto/admin-dashboard.dto';
import { Prisma, TaskStatus } from '../../../generated/prisma/client';

@Injectable()
export class AdminDashboardEmployeeTasksService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Retrieves an employee's tasks with computed status (completed, pending, overdue),
   * due date, and latest completed date.
   */
  async getEmployeeTasks(employeeId: string, query: QueryEmployeeTasksDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: employeeId },
      select: {
        id: true,
        name: true,
        email: true,
        userCode: true,
      },
    });

    if (!user) {
      throw new NotFoundException(`Employee with ID "${employeeId}" not found.`);
    }

    const { from, to } = resolveAdminDateRange(query.from, query.to);
    const now = new Date();

    const baseWhere: Prisma.TaskWhereInput = {
      assigneeId: employeeId,
      deletedAt: null,
      createdAt: { gte: from, lte: to },
    };

    // If a raw status or high-level filter is provided:
    if (query.status) {
      const s = query.status.toUpperCase();
      if (s === 'COMPLETED') {
        baseWhere.status = TaskStatus.COMPLETED;
      } else if (s === 'CANCELLED') {
        baseWhere.status = TaskStatus.CANCELLED;
      } else if (s === 'OVERDUE') {
        baseWhere.status = { notIn: [TaskStatus.COMPLETED, TaskStatus.CANCELLED] };
        baseWhere.dueDate = { lt: now };
      } else if (s === 'PENDING') {
        baseWhere.status = { notIn: [TaskStatus.COMPLETED, TaskStatus.CANCELLED] };
        baseWhere.OR = [{ dueDate: null }, { dueDate: { gte: now } }];
      } else if (Object.values(TaskStatus).includes(s as TaskStatus)) {
        baseWhere.status = s as TaskStatus;
      }
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const [total, tasks] = await Promise.all([
      this.prisma.task.count({ where: baseWhere }),
      this.prisma.task.findMany({
        where: baseWhere,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          taskCode: true,
          title: true,
          priority: true,
          status: true,
          progress: true,
          startDate: true,
          dueDate: true,
          createdAt: true,
          statusHistory: {
            where: { newStatus: TaskStatus.COMPLETED },
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { createdAt: true },
          },
        },
      }),
    ]);

    const items = tasks.map((task) => {
      let computedStatus: 'completed' | 'pending' | 'overdue' | 'cancelled';
      if (task.status === TaskStatus.CANCELLED) {
        computedStatus = 'cancelled';
      } else if (task.status === TaskStatus.COMPLETED) {
        computedStatus = 'completed';
      } else if (computeIsOverdue(task, now)) {
        computedStatus = 'overdue';
      } else {
        computedStatus = 'pending';
      }

      const completedDate = task.statusHistory[0]?.createdAt
        ? task.statusHistory[0].createdAt.toISOString()
        : null;

      return {
        id: task.id,
        taskCode: task.taskCode,
        title: task.title,
        priority: task.priority,
        rawStatus: task.status,
        computedStatus,
        progress: task.progress,
        startDate: task.startDate ? task.startDate.toISOString().split('T')[0] : null,
        dueDate: task.dueDate ? task.dueDate.toISOString().split('T')[0] : null,
        completedDate,
        createdAt: task.createdAt.toISOString(),
      };
    });

    return {
      employee: {
        id: user.id,
        name: user.name,
        email: user.email,
        code: user.userCode,
      },
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      dateRange: {
        from: from.toISOString(),
        to: to.toISOString(),
      },
    };
  }

  /**
   * Aggregates tasks summary per employee (total, completed, pending, overdue, completion rate %).
   * Excludes CANCELLED tasks from total and completion percentage rate calculations.
   */
  async getTasksSummary(query: QueryDateRangeDto) {
    const { from, to } = resolveAdminDateRange(query.from, query.to);
    const now = new Date();

    const tasks = await this.prisma.task.findMany({
      where: {
        createdAt: { gte: from, lte: to },
        deletedAt: null,
        assigneeId: { not: null },
      },
      include: {
        assignee: {
          select: {
            id: true,
            name: true,
            email: true,
            userCode: true,
            departments: { select: { department: { select: { name: true } } } },
          },
        },
      },
    });

    // Group by assignee
    const employeeMap = new Map<
      string,
      {
        employee: {
          id: string;
          name: string;
          email: string;
          code: string;
          department: string | null;
        };
        total: number;
        completed: number;
        pending: number;
        overdue: number;
        cancelled: number;
      }
    >();

    for (const task of tasks) {
      if (!task.assigneeId || !task.assignee) continue;
      const empId = task.assigneeId;

      let entry = employeeMap.get(empId);
      if (!entry) {
        entry = {
          employee: {
            id: task.assignee.id,
            name: task.assignee.name,
            email: task.assignee.email,
            code: task.assignee.userCode,
            department: task.assignee.departments[0]?.department?.name || null,
          },
          total: 0,
          completed: 0,
          pending: 0,
          overdue: 0,
          cancelled: 0,
        };
        employeeMap.set(empId, entry);
      }

      if (task.status === TaskStatus.CANCELLED) {
        entry.cancelled++;
        continue;
      }

      entry.total++;

      if (task.status === TaskStatus.COMPLETED) {
        entry.completed++;
      } else {
        entry.pending++;
        if (computeIsOverdue(task, now)) {
          entry.overdue++;
        }
      }
    }

    const summary = Array.from(employeeMap.values()).map((e) => {
      const completionRatePercentage = calculateCompletionRate(e.completed, e.total);
      return {
        employeeId: e.employee.id,
        employeeName: e.employee.name,
        employeeCode: e.employee.code,
        email: e.employee.email,
        department: e.employee.department,
        totalTasks: e.total,
        completedTasks: e.completed,
        pendingTasks: e.pending,
        overdueTasks: e.overdue,
        cancelledTasks: e.cancelled,
        completionRatePercentage,
      };
    });

    summary.sort((a, b) => b.completedTasks - a.completedTasks);

    return {
      summary,
      totalEmployees: summary.length,
      dateRange: {
        from: from.toISOString(),
        to: to.toISOString(),
      },
    };
  }
}
