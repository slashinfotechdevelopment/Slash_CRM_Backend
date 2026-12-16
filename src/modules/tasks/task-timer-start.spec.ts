import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { TaskPauseReason, TaskStatus, TaskTimerStatus } from '../../generated/prisma/client';
import { createTaskTimerFixture, mockEmployeeId, mockOtherEmployeeId, mockTaskId, mockOtherTaskId, baseMockTask } from './utils/task-timer-fixture.util';

describe('TasksTimerService (Unit Tests)', () => {
  let fixture: Awaited<ReturnType<typeof createTaskTimerFixture>>;

  beforeEach(async () => {
    fixture = await createTaskTimerFixture();
  });

  describe('playTimer', () => {
    it('should start timer on TODO task, advance status to IN_PROGRESS, and record status history', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue(baseMockTask);
      // Query raw responses:
      // 1. Lock user
      // 2. Lock task
      // 3. Find running entries (none)
      // 4. Find open pauses (none)
      fixture.prismaMock.$queryRaw
        .mockResolvedValueOnce([{ id: mockEmployeeId }])
        .mockResolvedValueOnce([{ id: mockTaskId, task_code: 'TASK100', status: TaskStatus.TODO, deleted_at: null }])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);

      const mockEntry = {
        id: 'entry-1',
        taskId: mockTaskId,
        userId: mockEmployeeId,
        workDate: new Date('2026-11-05T00:00:00.000Z'),
        startedAt: new Date(),
        status: TaskTimerStatus.RUNNING,
      };
      fixture.prismaMock.taskTimeEntry.create.mockResolvedValue(mockEntry);

      const result = await fixture.taskTimerStartService.playTimer(mockTaskId, mockEmployeeId, 'EMPLOYEE', {});

      expect(result.message).toContain('Timer started successfully');
      expect(result.isTaskSwitch).toBe(false);
      expect(fixture.prismaMock.task.update).toHaveBeenCalledWith({
        where: { id: mockTaskId },
        data: { status: TaskStatus.IN_PROGRESS },
      });
      expect(fixture.prismaMock.taskStatusHistory.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          taskId: mockTaskId,
          previousStatus: TaskStatus.TODO,
          newStatus: TaskStatus.IN_PROGRESS,
          changedById: mockEmployeeId,
        }),
      });
      expect(fixture.prismaMock.taskActivityLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          taskId: mockTaskId,
          performedBy: mockEmployeeId,
          action: 'TIMER_STARTED',
        }),
      });
    });

    it('should return existing timer idempotently if already running on the same task', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({
        ...baseMockTask,
        status: TaskStatus.IN_PROGRESS,
      });

      const startedAt = new Date(Date.now() - 60000); // 1 minute ago
      fixture.prismaMock.$queryRaw
        .mockResolvedValueOnce([{ id: mockEmployeeId }])
        .mockResolvedValueOnce([{ id: mockTaskId, task_code: 'TASK100', status: TaskStatus.IN_PROGRESS, deleted_at: null }])
        .mockResolvedValueOnce([
          {
            id: 'entry-1',
            task_id: mockTaskId,
            started_at: startedAt,
            work_date: new Date('2026-11-05T00:00:00.000Z'),
          },
        ]);

      const result = await fixture.taskTimerStartService.playTimer(mockTaskId, mockEmployeeId, 'EMPLOYEE', {});

      expect(result.message).toContain('already running');
      expect(result.isTaskSwitch).toBe(false);
      expect(result.entry.elapsedSeconds).toBeGreaterThanOrEqual(60);
      expect(fixture.prismaMock.taskTimeEntry.create).not.toHaveBeenCalled();
    });

    it('should auto-pause running Task A with reason TASK_SWITCH when playing Task B', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({
        ...baseMockTask,
        id: mockOtherTaskId,
        taskCode: 'TASK200',
        status: TaskStatus.IN_PROGRESS,
      });

      const startedAt = new Date(Date.now() - 120000); // 2 minutes ago on Task A
      fixture.prismaMock.$queryRaw
        .mockResolvedValueOnce([{ id: mockEmployeeId }])
        .mockResolvedValueOnce([{ id: mockOtherTaskId, task_code: 'TASK200', status: TaskStatus.IN_PROGRESS, deleted_at: null }])
        .mockResolvedValueOnce([
          {
            id: 'entry-task-A',
            task_id: mockTaskId, // running on task A
            started_at: startedAt,
            work_date: new Date('2026-11-05T00:00:00.000Z'),
          },
        ])
        .mockResolvedValueOnce([]); // no open pause on Task B

      fixture.prismaMock.taskTimeEntry.create.mockResolvedValue({
        id: 'entry-task-B',
        taskId: mockOtherTaskId,
        userId: mockEmployeeId,
        workDate: new Date('2026-11-05T00:00:00.000Z'),
        startedAt: new Date(),
        status: TaskTimerStatus.RUNNING,
      });

      const result = await fixture.taskTimerStartService.playTimer(mockOtherTaskId, mockEmployeeId, 'EMPLOYEE', {});

      expect(result.isTaskSwitch).toBe(true);
      // Verify Task A was closed with PAUSED and pause record created
      expect(fixture.prismaMock.taskTimeEntry.update).toHaveBeenCalledWith({
        where: { id: 'entry-task-A' },
        data: expect.objectContaining({
          status: TaskTimerStatus.PAUSED,
        }),
      });
      expect(fixture.prismaMock.taskTimePause.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          taskId: mockTaskId,
          userId: mockEmployeeId,
          precedingTimeEntryId: 'entry-task-A',
          reason: TaskPauseReason.TASK_SWITCH,
        }),
      });
      expect(fixture.prismaMock.taskTimeEntry.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          taskId: mockOtherTaskId,
          userId: mockEmployeeId,
          status: TaskTimerStatus.RUNNING,
        }),
      });
    });

    it('should reject play on COMPLETED or CANCELLED task with BadRequestException', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({
        ...baseMockTask,
        status: TaskStatus.COMPLETED,
      });

      await expect(
        fixture.taskTimerStartService.playTimer(mockTaskId, mockEmployeeId, 'EMPLOYEE', {}),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject play on task assigned to someone else with ForbiddenException', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({
        ...baseMockTask,
        assigneeId: mockOtherEmployeeId,
      });

      await expect(
        fixture.taskTimerStartService.playTimer(mockTaskId, mockEmployeeId, 'EMPLOYEE', {}),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('resumeTimer', () => {
    it('should resume paused task, close open pause, and start new work entry', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue(baseMockTask);
      const pausedAt = new Date(Date.now() - 900000); // 15 min ago

      fixture.prismaMock.$queryRaw
        .mockResolvedValueOnce([{ id: mockEmployeeId }])
        .mockResolvedValueOnce([{ id: mockTaskId, task_code: 'TASK100', status: TaskStatus.IN_PROGRESS, deleted_at: null }])
        .mockResolvedValueOnce([]) // no running timer currently
        .mockResolvedValueOnce([{ id: 'pause-open', paused_at: pausedAt }]);

      fixture.prismaMock.taskTimeEntry.create.mockResolvedValue({
        id: 'entry-resumed',
        taskId: mockTaskId,
        userId: mockEmployeeId,
        workDate: new Date('2026-11-05T00:00:00.000Z'),
        startedAt: new Date(),
        status: TaskTimerStatus.RUNNING,
      });

      const res = await fixture.taskTimerStartService.resumeTimer(mockTaskId, mockEmployeeId, 'EMPLOYEE', {});

      expect(res.message).toContain('Timer resumed successfully');
      expect(fixture.prismaMock.taskTimePause.update).toHaveBeenCalledWith({
        where: { id: 'pause-open' },
        data: expect.objectContaining({
          followingTimeEntryId: 'entry-resumed',
        }),
      });
      expect(fixture.prismaMock.taskTimeEntry.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          taskId: mockTaskId,
          userId: mockEmployeeId,
          status: TaskTimerStatus.RUNNING,
        }),
      });
    });
  });
});
