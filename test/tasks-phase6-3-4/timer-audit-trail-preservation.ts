import request from 'supertest';
import { TaskPauseReason, TaskStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerTimerAuditTrailPreservation(fixture: Fixture) {
  describe('9. Timer & Audit Trail Preservation', () => {
    it('Scenario 34: Review cycles preserve historical time entries and durations without corruption', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Time Preservation Workflow Task',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.TODO,
      });

      // 1. Play timer
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/timer/play`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({})
        .expect(200);

      // 2. Pause timer with TEA_BREAK
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/timer/pause`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ reason: 'TEA_BREAK' })
        .expect(200);

      // 3. Resume timer
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/timer/resume`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({})
        .expect(200);

      // 4. Submit for review (auto-pauses timer)
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/submit`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ notes: 'Deliverable complete' })
        .expect(200);

      // 5. Manager approves
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/approve`)
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .send({ feedback: 'Approved with full time audit intact' })
        .expect(200);

      // Verify time entries are intact
      const entries = await fixture.prisma.taskTimeEntry.findMany({
        where: { taskId: task.id, userId: fixture.emp1DeptAId },
      });
      expect(entries.length).toBe(2);
      expect(entries.every((e) => e.endedAt !== null)).toBe(true);

      const pauses = await fixture.prisma.taskTimePause.findMany({
        where: { taskId: task.id, userId: fixture.emp1DeptAId },
      });
      expect(pauses.length).toBe(2); // One TEA_BREAK, one TASK_STATUS_CHANGE from submit
      const statusChangePause = pauses.find((p) => p.reason === TaskPauseReason.TASK_STATUS_CHANGE);
      expect(statusChangePause).toBeDefined();
    });

    it('Scenario 35: GET /api/tasks/:id/history reflects all workflow events in audit logs', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Audit History Verification Task',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.IN_PROGRESS,
      });

      // Submit
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/submit`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ notes: 'Initial delivery' })
        .expect(200);

      // Approve
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/approve`)
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .send({ feedback: 'Verified' })
        .expect(200);

      // History query
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${task.id}/history`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(200);

      const actions = res.body.data.activityLogs.map((l: any) => l.action);
      expect(actions).toContain('TASK_SUBMITTED_FOR_REVIEW');
      expect(actions).toContain('TASK_REVIEW_APPROVED');

      const statuses = res.body.data.statusHistory.map((s: any) => s.newStatus);
      expect(statuses).toContain(TaskStatus.IN_REVIEW);
      expect(statuses).toContain(TaskStatus.COMPLETED);
    });
  });
}
