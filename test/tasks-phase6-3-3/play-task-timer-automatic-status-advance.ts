import request from 'supertest';
import { TaskStatus, TaskTimerStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerPlayTaskTimerAutomaticStatusAdvance(fixture: Fixture) {
  describe('1. Play Task Timer & Automatic Status Advance', () => {
    it('Scenario 1: Employee starts Task A (play endpoint advances TODO to IN_PROGRESS)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskAId}/timer/play`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ deviceType: 'WEB' })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.message).toContain('Timer started successfully');
      expect(res.body.data.isTaskSwitch).toBe(false);
      expect(res.body.data.entry.status).toBe(TaskTimerStatus.RUNNING);

      // Verify DB Task status moved from TODO to IN_PROGRESS
      const task = await fixture.prisma.task.findUniqueOrThrow({ where: { id: fixture.taskAId } });
      expect(task.status).toBe(TaskStatus.IN_PROGRESS);

      // Verify active_user_id in DB is set to emp1DeptAId
      const activeEntry = await fixture.prisma.taskTimeEntry.findFirst({
        where: { userId: fixture.emp1DeptAId, endedAt: null },
      });
      expect(activeEntry).toBeDefined();
      expect(activeEntry?.taskId).toBe(fixture.taskAId);
      expect(activeEntry?.status).toBe(TaskTimerStatus.RUNNING);

      // Verify Status History and Activity Log recorded
      const histories = await fixture.prisma.taskStatusHistory.findMany({ where: { taskId: fixture.taskAId } });
      expect(histories.some((h) => h.previousStatus === TaskStatus.TODO && h.newStatus === TaskStatus.IN_PROGRESS)).toBe(true);

      const logs = await fixture.prisma.taskActivityLog.findMany({ where: { taskId: fixture.taskAId } });
      expect(logs.some((l) => l.action === 'TIMER_STARTED')).toBe(true);
    });

    it('Scenario 1b: Re-playing already running Task A is idempotent', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskAId}/timer/play`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({})
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.message).toContain('already running');
      expect(res.body.data.isTaskSwitch).toBe(false);

      // Exactly 1 running entry in DB
      const runningCount = await fixture.prisma.taskTimeEntry.count({
        where: { userId: fixture.emp1DeptAId, endedAt: null },
      });
      expect(runningCount).toBe(1);
    });
  });
}
