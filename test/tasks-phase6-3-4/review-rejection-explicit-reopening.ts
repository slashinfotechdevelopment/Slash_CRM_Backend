import request from 'supertest';
import { TaskReviewOutcome, TaskStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerReviewRejectionExplicitReopening(fixture: Fixture) {
  describe('5. Review Rejection & Explicit Reopening', () => {
    it('Scenario 19: Reviewer rejects task review -> Review outcome REJECTED and task returns to REOPENED', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Review Rejection Test Task',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.IN_PROGRESS,
      });

      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/submit`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ notes: 'Deliverable ready' })
        .expect(200);

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/reject`)
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .send({ feedback: 'Deliverable fails core integration test specs.', reopenTask: true })
        .expect(200);

      expect(res.body.data.status).toBe(TaskStatus.REOPENED);
      expect(res.body.data.review.outcome).toBe(TaskReviewOutcome.REJECTED);
    });

    it('Scenario 20: Reopening a completed task via POST /api/tasks/:id/reopen succeeds for authorized supervisor', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Completed Task to Reopen',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.COMPLETED,
        progress: 100,
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/reopen`)
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .send({ reason: 'Reopened to include additional client feedback' })
        .expect(200);

      expect(res.body.data.status).toBe(TaskStatus.REOPENED);

      const dbTask = await fixture.prisma.task.findUniqueOrThrow({ where: { id: task.id } });
      expect(dbTask.status).toBe(TaskStatus.REOPENED);
    });
  });
}
