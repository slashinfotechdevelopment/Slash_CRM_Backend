import request from 'supertest';
import { TaskPauseReason, TaskTimerStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerAutomaticTaskSwitchingSingleRunningTimerRule(fixture: Fixture) {
  describe('2. Automatic Task Switching & Single Running Timer Rule', () => {
    it('Scenario 2: Employee starts Task B; Task A automatically pauses with TASK_SWITCH', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskBId}/timer/play`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({})
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.message).toContain('Timer started successfully');
      expect(res.body.data.isTaskSwitch).toBe(true);

      // 1. Task A work entry is closed with PAUSED
      const taskAEntry = await fixture.prisma.taskTimeEntry.findFirst({
        where: { taskId: fixture.taskAId, userId: fixture.emp1DeptAId },
        orderBy: { startedAt: 'desc' },
      });
      expect(taskAEntry?.endedAt).not.toBeNull();
      expect(taskAEntry?.status).toBe(TaskTimerStatus.PAUSED);

      // 2. Pause record exists for Task A with TASK_SWITCH
      const taskAPause = await fixture.prisma.taskTimePause.findFirst({
        where: { taskId: fixture.taskAId, userId: fixture.emp1DeptAId },
      });
      expect(taskAPause).toBeDefined();
      expect(taskAPause?.reason).toBe(TaskPauseReason.TASK_SWITCH);
      expect(taskAPause?.precedingTimeEntryId).toBe(taskAEntry?.id);

      // 3. Task B now has the single active running entry
      const activeEntry = await fixture.prisma.taskTimeEntry.findFirst({
        where: { userId: fixture.emp1DeptAId, endedAt: null },
      });
      expect(activeEntry?.taskId).toBe(fixture.taskBId);
      expect(activeEntry?.status).toBe(TaskTimerStatus.RUNNING);
    });

    it('Scenario 3: DB & Constraint Proof - Exactly one running work entry per employee', async () => {
      const runningCount = await fixture.prisma.taskTimeEntry.count({
        where: { userId: fixture.emp1DeptAId, endedAt: null },
      });
      expect(runningCount).toBe(1);

      // Direct MySQL raw query verification
      const rawCount = await fixture.prisma.$queryRaw<Array<{ count: bigint }>>`
        SELECT COUNT(*) as count FROM task_time_entries WHERE user_id = ${fixture.emp1DeptAId} AND ended_at IS NULL
      `;
      expect(Number(rawCount[0].count)).toBe(1);
    });
  });
}
