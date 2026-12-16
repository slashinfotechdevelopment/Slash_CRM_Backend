import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { TaskPriority, TaskStatus, RecordStatus } from '../../generated/prisma/enums';
import { createTasksServiceFixture } from './utils/task-record-fixture.util';

describe('TasksService (Unit Tests)', () => {
  let services: Awaited<ReturnType<typeof createTasksServiceFixture>>['services'];
  let prismaMock: any;
  let taskCodeServiceMock: any;

  beforeEach(async () => {
    ({ services, prismaMock, taskCodeServiceMock } = await createTasksServiceFixture());
  });

  describe('createTask', () => {
    it('should reject client users from creating tasks', async () => {
      await expect(
        services.taskCreateService.createTask('client_1', 'CLIENT', {
          title: 'Client task',
          description: 'Desc',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should create self-assigned task for an employee and derive department', async () => {
      prismaMock.userDepartment.findMany.mockResolvedValue([
        { departmentId: 'dept_dev', isPrimary: true },
      ]);

      const createdTaskMock = {
        id: 'task_1',
        taskCode: 'TASK001',
        title: 'Build feature',
        description: 'Implement backend',
        priority: TaskPriority.MEDIUM,
        status: TaskStatus.TODO,
        category: 'GENERAL',
        progress: 0,
        departmentId: 'dept_dev',
        createdById: 'emp_1',
        assigneeId: 'emp_1',
      };

      prismaMock.task.create.mockResolvedValue(createdTaskMock);
      prismaMock.task.findUniqueOrThrow.mockResolvedValue(createdTaskMock);

      const result = await services.taskCreateService.createTask('emp_1', 'EMPLOYEE', {
        title: 'Build feature',
        description: 'Implement backend',
      });

      expect(result).toBeDefined();
      expect(taskCodeServiceMock.generateNextCode).toHaveBeenCalled();
      expect(prismaMock.task.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            taskCode: 'TASK001',
            createdById: 'emp_1',
            assigneeId: 'emp_1',
            departmentId: 'dept_dev',
          }),
        }),
      );
      expect(prismaMock.taskAssignmentHistory.create).toHaveBeenCalled();
      expect(prismaMock.taskStatusHistory.create).toHaveBeenCalled();
      expect(prismaMock.taskActivityLog.create).toHaveBeenCalled();
    });

    it('should reject assigning task to inactive user', async () => {
      prismaMock.userPermission.findFirst.mockResolvedValue({ effect: 'ALLOW' });
      prismaMock.user.findUnique.mockResolvedValue({
        id: 'emp_inactive',
        status: RecordStatus.INACTIVE,
        deletedAt: null,
        userType: { code: 'EMPLOYEE' },
      });

      await expect(
        services.taskCreateService.createTask('admin_1', 'EMPLOYEE', {
          title: 'Task',
          description: 'Desc',
          assigneeId: 'emp_inactive',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject assigning task to client account', async () => {
      prismaMock.userPermission.findFirst.mockResolvedValue({ effect: 'ALLOW' });
      prismaMock.user.findUnique.mockResolvedValue({
        id: 'client_1',
        status: RecordStatus.ACTIVE,
        deletedAt: null,
        userType: { code: 'CLIENT' },
      });

      await expect(
        services.taskCreateService.createTask('admin_1', 'EMPLOYEE', {
          title: 'Task',
          description: 'Desc',
          assigneeId: 'client_1',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject employee assigning a task to protected Super Admin', async () => {
      prismaMock.userPermission.findFirst.mockResolvedValue({ effect: 'ALLOW' });
      prismaMock.user.findUnique.mockResolvedValue({
        id: 'admin_target',
        status: RecordStatus.ACTIVE,
        deletedAt: null,
        userType: { code: 'SUPER_ADMIN' },
      });

      await expect(
        services.taskCreateService.createTask('emp_1', 'EMPLOYEE', {
          title: 'Task',
          description: 'Desc',
          assigneeId: 'admin_target',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject dueDate earlier than startDate', async () => {
      prismaMock.userDepartment.findMany.mockResolvedValue([
        { departmentId: 'dept_dev', isPrimary: true },
      ]);

      await expect(
        services.taskCreateService.createTask('emp_1', 'EMPLOYEE', {
          title: 'Task',
          description: 'Desc',
          startDate: '2026-11-10',
          dueDate: '2026-11-05',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('updateTask', () => {
    it('should reject updating deleted task', async () => {
      prismaMock.task.findFirst.mockResolvedValue({
        id: 'task_1',
        title: 'Task',
        deletedAt: new Date(),
      });

      await expect(
        services.taskRecordWriteService.updateTask('task_1', 'admin_1', 'EMPLOYEE', {
          title: 'New title',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should record TaskStatusHistory when status changes', async () => {
      prismaMock.task.findFirst.mockResolvedValue({
        id: 'task_1',
        title: 'Task',
        status: TaskStatus.TODO,
        deletedAt: null,
      });

      prismaMock.task.update.mockResolvedValue({
        id: 'task_1',
        status: TaskStatus.IN_PROGRESS,
      });
      prismaMock.task.findUniqueOrThrow.mockResolvedValue({
        id: 'task_1',
        status: TaskStatus.IN_PROGRESS,
      });

      await services.taskRecordWriteService.updateTask('task_1', 'emp_1', 'EMPLOYEE', {
        status: TaskStatus.IN_PROGRESS,
        statusComment: 'Started coding',
      });

      expect(prismaMock.taskStatusHistory.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            taskId: 'task_1',
            previousStatus: TaskStatus.TODO,
            newStatus: TaskStatus.IN_PROGRESS,
            comment: 'Started coding',
          }),
        }),
      );
    });
  });

  describe('deleteTask', () => {
    it('should soft delete task by setting deletedAt', async () => {
      prismaMock.task.findFirst.mockResolvedValue({
        id: 'task_1',
        taskCode: 'TASK001',
        deletedAt: null,
      });

      const res = await services.taskRecordWriteService.deleteTask('task_1', 'admin_1', 'EMPLOYEE');
      expect(res.success).toBe(true);
      expect(prismaMock.task.update).toHaveBeenCalledWith({
        where: { id: 'task_1' },
        data: { deletedAt: expect.any(Date) },
      });
      expect(prismaMock.taskActivityLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            taskId: 'task_1',
            action: 'TASK_DELETED',
          }),
        }),
      );
    });
  });

  describe('getTaskHistory', () => {
    it('should return assignment, status, and activity histories', async () => {
      prismaMock.task.findFirst.mockResolvedValue({
        id: 'task_1',
        deletedAt: null,
      });

      prismaMock.taskAssignmentHistory.findMany.mockResolvedValue([
        { id: 'ah_1', newAssigneeId: 'emp_1' },
      ]);
      prismaMock.taskStatusHistory.findMany.mockResolvedValue([
        { id: 'sh_1', newStatus: TaskStatus.TODO },
      ]);
      prismaMock.taskActivityLog.findMany.mockResolvedValue([
        { id: 'act_1', action: 'TASK_CREATED' },
      ]);

      const history = await services.taskReadService.getTaskHistory('task_1', 'emp_1', 'EMPLOYEE');
      expect(history.taskId).toBe('task_1');
      expect(history.assignmentHistory.length).toBe(1);
      expect(history.statusHistory.length).toBe(1);
      expect(history.activityLogs.length).toBe(1);
    });
  });
});
