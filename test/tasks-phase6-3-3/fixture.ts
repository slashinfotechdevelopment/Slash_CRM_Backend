import { createTaskTestUser } from '../e2e/session-fixtures';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../src/database/prisma.service';
import { TaskPriority, TaskStatus } from '../../src/generated/prisma/enums';

export class Fixture {
  app!: INestApplication;
  prisma!: PrismaService;
  jwtService!: JwtService;
  superAdminId!: string;
  superAdminToken!: string;
  adminDeptAId!: string;
  adminDeptAToken!: string;
  emp1DeptAId!: string;
  emp1DeptAToken!: string;
  emp1SessionId!: string;
  emp2DeptAId!: string;
  emp2DeptAToken!: string;
  emp3DeptBId!: string;
  emp3DeptBToken!: string;
  deptAId!: string;
  deptBId!: string;
  taskAId!: string;
  taskBId!: string;
  taskDeptBId!: string;
  clientId!: string;
  clientToken!: string;
  createdTaskIds: string[] = [];
  createdUserIds: string[] = [];

  async createTestTaskDirect(data: {
    title: string;
    description?: string;
    createdById: string;
    assigneeId?: string | null;
    departmentId: string;
    status?: TaskStatus;
    priority?: TaskPriority;
    progress?: number;
    startDate?: Date;
    dueDate?: Date;
  }) {
    const taskCode = `TMR_${Date.now()}_${Math.floor(Math.random() * 10000)}`.substring(0, 30);
    const task = await this.prisma.task.create({
      data: {
        taskCode,
        title: data.title,
        description: data.description ?? 'Timer test task',
        priority: data.priority ?? TaskPriority.MEDIUM,
        status: data.status ?? TaskStatus.TODO,
        progress: data.progress ?? 0,
        startDate: data.startDate ?? new Date(),
        dueDate: data.dueDate,
        createdByUser: { connect: { id: data.createdById } },
        department: { connect: { id: data.departmentId } },
        ...(data.assigneeId ? { assignee: { connect: { id: data.assigneeId } } } : {}),
      },
    });
    this.createdTaskIds.push(task.id);
    return task;
  }

  async createTestUser(
    prefix: string,
    userTypeCode: 'SUPER_ADMIN' | 'EMPLOYEE' | 'CLIENT',
    deptId: string,
    roleCode: string,
  ) {
      const result = await createTaskTestUser(this.prisma, this.jwtService, prefix, userTypeCode, deptId, roleCode);
      this.createdUserIds.push(result.user.id);
      return result;
    }
}
