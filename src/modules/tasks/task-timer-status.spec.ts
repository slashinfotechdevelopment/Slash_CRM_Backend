import { DeviceType, TaskPauseReason, TaskTimerStatus } from '../../generated/prisma/client';
import { createTaskTimerFixture, mockEmployeeId, mockTaskId, baseMockTask } from './utils/task-timer-fixture.util';

describe('TasksTimerService (Unit Tests)', () => {
  let fixture: Awaited<ReturnType<typeof createTaskTimerFixture>>;

  beforeEach(async () => {
    fixture = await createTaskTimerFixture();
  });

  describe('getActiveTimer', () => {
    it('should return running timer with live elapsed seconds', async () => {
      const startedAt = new Date(Date.now() - 45000); // 45s ago
      fixture.prismaMock.taskTimeEntry.findFirst.mockResolvedValue({
        id: 'running-entry',
        taskId: mockTaskId,
        workDate: new Date('2026-11-05T00:00:00.000Z'),
        startedAt,
        status: TaskTimerStatus.RUNNING,
        deviceType: DeviceType.WEB,
        task: baseMockTask,
      });

      const res = await fixture.taskTimerStatusService.getActiveTimer(mockEmployeeId);
      expect(res.hasActiveTimer).toBe(true);
      expect(res.isRunning).toBe(true);
      expect(res.isPaused).toBe(false);
      expect(res.entry?.elapsedSeconds).toBeGreaterThanOrEqual(45);
      expect(res.task?.taskCode).toBe('TASK100');
    });

    it('should return open pause details when timer is paused', async () => {
      fixture.prismaMock.taskTimeEntry.findFirst.mockResolvedValue(null);
      const pausedAt = new Date(Date.now() - 90000); // 90s ago
      fixture.prismaMock.taskTimePause.findFirst.mockResolvedValue({
        id: 'open-pause',
        taskId: mockTaskId,
        pausedAt,
        reason: TaskPauseReason.TEA_BREAK,
        customDescription: null,
        task: baseMockTask,
        precedingEntry: {
          id: 'preceding-entry',
          startedAt: new Date(Date.now() - 600000),
          endedAt: pausedAt,
          durationSeconds: 510,
          workDate: new Date('2026-11-05T00:00:00.000Z'),
        },
      });

      const res = await fixture.taskTimerStatusService.getActiveTimer(mockEmployeeId);
      expect(res.hasActiveTimer).toBe(true);
      expect(res.isRunning).toBe(false);
      expect(res.isPaused).toBe(true);
      expect(res.activePause?.reason).toBe(TaskPauseReason.TEA_BREAK);
      expect(res.activePause?.pauseElapsedSeconds).toBeGreaterThanOrEqual(90);
    });

    it('should return idle when neither running nor paused', async () => {
      fixture.prismaMock.taskTimeEntry.findFirst.mockResolvedValue(null);
      fixture.prismaMock.taskTimePause.findFirst.mockResolvedValue(null);

      const res = await fixture.taskTimerStatusService.getActiveTimer(mockEmployeeId);
      expect(res.hasActiveTimer).toBe(false);
      expect(res.isRunning).toBe(false);
      expect(res.isPaused).toBe(false);
      expect(res.entry).toBeNull();
    });
  });
});
