import { BadRequestException } from '@nestjs/common';
import { TaskPauseReason, TaskTimerStatus } from '../../generated/prisma/client';
import { createTaskTimerFixture, mockEmployeeId, mockTaskId, baseMockTask } from './utils/task-timer-fixture.util';

describe('TasksTimerService (Unit Tests)', () => {
  let fixture: Awaited<ReturnType<typeof createTaskTimerFixture>>;

  beforeEach(async () => {
    fixture = await createTaskTimerFixture();
  });

  describe('pauseTimer', () => {
    it('should reject system-generated pause reasons TASK_SWITCH, LOGOUT, and TASK_STATUS_CHANGE', async () => {
      await expect(
        fixture.taskTimerStopService.pauseTimer(mockTaskId, mockEmployeeId, 'EMPLOYEE', {
          reason: TaskPauseReason.TASK_SWITCH,
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        fixture.taskTimerStopService.pauseTimer(mockTaskId, mockEmployeeId, 'EMPLOYEE', {
          reason: TaskPauseReason.LOGOUT,
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        fixture.taskTimerStopService.pauseTimer(mockTaskId, mockEmployeeId, 'EMPLOYEE', {
          reason: TaskPauseReason.TASK_STATUS_CHANGE,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject OTHER pause reason if customDescription is omitted', async () => {
      await expect(
        fixture.taskTimerStopService.pauseTimer(mockTaskId, mockEmployeeId, 'EMPLOYEE', {
          reason: TaskPauseReason.OTHER,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should accept all supported manual pause reasons and close running entry', async () => {
      const validReasons = [
        TaskPauseReason.TEA_BREAK,
        TaskPauseReason.LUNCH,
        TaskPauseReason.PERSONAL_WORK,
        TaskPauseReason.MEETING,
        TaskPauseReason.WAITING,
        TaskPauseReason.TECHNICAL_ISSUE,
      ];

      for (const reason of validReasons) {
        fixture.prismaMock.task.findFirst.mockResolvedValue(baseMockTask);
        const startedAt = new Date(Date.now() - 300000); // 5 min ago
        fixture.prismaMock.$queryRaw
          .mockResolvedValueOnce([{ id: mockEmployeeId }])
          .mockResolvedValueOnce([{ id: 'entry-running', started_at: startedAt }]);

        fixture.prismaMock.taskTimePause.create.mockResolvedValue({
          id: 'pause-1',
          taskId: mockTaskId,
          userId: mockEmployeeId,
          precedingTimeEntryId: 'entry-running',
          pausedAt: new Date(),
          reason,
          customDescription: null,
        });

        const res = await fixture.taskTimerStopService.pauseTimer(mockTaskId, mockEmployeeId, 'EMPLOYEE', {
          reason,
        });

        expect(res.message).toContain('Timer paused successfully');
        expect(res.pause.reason).toBe(reason);
        expect(fixture.prismaMock.taskTimeEntry.update).toHaveBeenCalledWith({
          where: { id: 'entry-running' },
          data: expect.objectContaining({
            status: TaskTimerStatus.PAUSED,
          }),
        });
      }
    });

    it('should accept OTHER with valid customDescription', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue(baseMockTask);
      fixture.prismaMock.$queryRaw
        .mockResolvedValueOnce([{ id: mockEmployeeId }])
        .mockResolvedValueOnce([{ id: 'entry-running', started_at: new Date() }]);

      fixture.prismaMock.taskTimePause.create.mockResolvedValue({
        id: 'pause-other',
        taskId: mockTaskId,
        userId: mockEmployeeId,
        precedingTimeEntryId: 'entry-running',
        pausedAt: new Date(),
        reason: TaskPauseReason.OTHER,
        customDescription: 'Doctor visit',
      });

      const res = await fixture.taskTimerStopService.pauseTimer(mockTaskId, mockEmployeeId, 'EMPLOYEE', {
        reason: TaskPauseReason.OTHER,
        customDescription: 'Doctor visit',
      });

      expect(res.pause.customDescription).toBe('Doctor visit');
    });

    it('should throw BadRequestException if no timer is running to pause', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue(baseMockTask);
      fixture.prismaMock.$queryRaw
        .mockResolvedValueOnce([{ id: mockEmployeeId }])
        .mockResolvedValueOnce([]); // no running entry

      await expect(
        fixture.taskTimerStopService.pauseTimer(mockTaskId, mockEmployeeId, 'EMPLOYEE', {
          reason: TaskPauseReason.TEA_BREAK,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('stopTimer', () => {
    it('should stop running timer, update status to STOPPED, without marking task COMPLETED', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue(baseMockTask);
      fixture.prismaMock.$queryRaw
        .mockResolvedValueOnce([{ id: mockEmployeeId }])
        .mockResolvedValueOnce([{ id: 'entry-to-stop', started_at: new Date(Date.now() - 60000) }])
        .mockResolvedValueOnce([]);

      const res = await fixture.taskTimerStopService.stopTimer(mockTaskId, mockEmployeeId, 'EMPLOYEE', {
        finalComment: 'Finished morning session',
      });

      expect(res.message).toContain('Timer stopped successfully');
      expect(fixture.prismaMock.taskTimeEntry.update).toHaveBeenCalledWith({
        where: { id: 'entry-to-stop' },
        data: expect.objectContaining({
          status: TaskTimerStatus.STOPPED,
        }),
      });
      // Ensure task status was NOT touched to COMPLETED
      expect(fixture.prismaMock.task.update).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException if neither running entry nor open pause exists', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue(baseMockTask);
      fixture.prismaMock.$queryRaw
        .mockResolvedValueOnce([{ id: mockEmployeeId }])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);

      await expect(
        fixture.taskTimerStopService.stopTimer(mockTaskId, mockEmployeeId, 'EMPLOYEE', {}),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
