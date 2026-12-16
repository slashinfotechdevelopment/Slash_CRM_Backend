import { BadRequestException } from '@nestjs/common';
import { TaskPauseReason, TaskStatus } from '../../generated/prisma/client';
import { createTaskWorkflowFixture } from './utils/task-workflow-fixture.util';

describe('TasksWorkflowService (Unit Tests)', () => {
  let fixture: Awaited<ReturnType<typeof createTaskWorkflowFixture>>;

  beforeEach(async () => {
    fixture = await createTaskWorkflowFixture();
  });

  describe('cancelTask and reopenTask', () => {
    it('should cancel task and auto-pause running timer', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({
        id: 'task_1',
        createdById: 'user_1',
        assigneeId: 'user_1',
        status: TaskStatus.IN_PROGRESS,
        deletedAt: null,
      });

      const res = await fixture.taskLifecycleService.cancelTask('task_1', 'user_1', 'EMPLOYEE', 'No longer needed');
      expect(res.success).toBe(true);
      expect(res.data.status).toBe(TaskStatus.CANCELLED);
      expect(fixture.taskTimerAutoPauseServiceMock.autoPauseRunningTask).toHaveBeenCalledWith(
        'user_1',
        TaskPauseReason.TASK_STATUS_CHANGE,
        'Task cancelled',
        fixture.prismaMock,
      );
    });

    it('should reject reopening a task that is not completed or cancelled', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({
        id: 'task_1',
        status: TaskStatus.IN_PROGRESS,
        deletedAt: null,
      });

      await expect(
        fixture.taskLifecycleService.reopenTask('task_1', 'user_1', 'SUPER_ADMIN'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should allow Super Admin to reopen a completed task', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({
        id: 'task_1',
        status: TaskStatus.COMPLETED,
        deletedAt: null,
      });

      const res = await fixture.taskLifecycleService.reopenTask('task_1', 'user_sa', 'SUPER_ADMIN', 'Reopening for phase 2');
      expect(res.success).toBe(true);
      expect(res.data.status).toBe(TaskStatus.REOPENED);
    });
  });
});
