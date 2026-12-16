import request from 'supertest';
import { TaskPauseReason, TaskTimerStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerPauseResumeLifecycleHistoryPreservation(fixture: Fixture) {
  describe('4. Pause & Resume Lifecycle & History Preservation', () => {
    it('Scenario 6a: Pause Task with manual reason (TEA_BREAK)', async () => {
      // Ensure Task A is running
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskAId}/timer/play`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({});

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskAId}/timer/pause`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ reason: TaskPauseReason.TEA_BREAK })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.message).toContain('Timer paused successfully');
      expect(res.body.data.pause.reason).toBe(TaskPauseReason.TEA_BREAK);

      // 0 running timers
      const runningCount = await fixture.prisma.taskTimeEntry.count({
        where: { userId: fixture.emp1DeptAId, endedAt: null },
      });
      expect(runningCount).toBe(0);

      // 1 open pause exists
      const openPause = await fixture.prisma.taskTimePause.findFirst({
        where: { taskId: fixture.taskAId, userId: fixture.emp1DeptAId, resumedAt: null },
      });
      expect(openPause).toBeDefined();
      expect(openPause?.reason).toBe(TaskPauseReason.TEA_BREAK);
    });

    it('Scenario 6b: Resume paused Task A', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskAId}/timer/resume`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({})
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.message).toContain('Timer resumed successfully');
      expect(res.body.data.entry.status).toBe(TaskTimerStatus.RUNNING);

      // Verify the open pause was closed and linked to the new entry
      const previousPause = await fixture.prisma.taskTimePause.findFirst({
        where: { taskId: fixture.taskAId, userId: fixture.emp1DeptAId, reason: TaskPauseReason.TEA_BREAK },
      });
      expect(previousPause?.resumedAt).not.toBeNull();
      expect(previousPause?.followingTimeEntryId).toBe(res.body.data.entry.id);

      // Exactly 1 running timer now
      const runningCount = await fixture.prisma.taskTimeEntry.count({
        where: { userId: fixture.emp1DeptAId, endedAt: null },
      });
      expect(runningCount).toBe(1);
    });
  });
}
