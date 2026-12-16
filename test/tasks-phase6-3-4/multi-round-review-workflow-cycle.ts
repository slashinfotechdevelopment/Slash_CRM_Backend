import request from 'supertest';
import { TaskReviewOutcome, TaskStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerMultiRoundReviewWorkflowCycle(fixture: Fixture) {
  describe('4. Multi-Round Review Workflow Cycle', () => {
    let cycleTaskId: string;

    it('Scenario 15: Reviewer requests changes on Round 1 -> Task moves to REOPENED with feedback', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Multi-Cycle Workflow Task',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.IN_PROGRESS,
      });
      cycleTaskId = task.id;

      // Submit Round 1
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${cycleTaskId}/submit`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ notes: 'Round 1 Submission' })
        .expect(200);

      // Manager requests changes
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${cycleTaskId}/request-changes`)
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .send({ feedback: 'Please add comprehensive error logging for external API failure.' })
        .expect(200);

      expect(res.body.data.status).toBe(TaskStatus.REOPENED);
      expect(res.body.data.review.outcome).toBe(TaskReviewOutcome.CHANGES_REQUESTED);

      const dbTask = await fixture.prisma.task.findUniqueOrThrow({ where: { id: cycleTaskId } });
      expect(dbTask.status).toBe(TaskStatus.REOPENED);
    });

    it('Scenario 16: Employee resumes work on reopened task and resubmits -> Round 2 created', async () => {
      // Employee plays timer on reopened task
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${cycleTaskId}/timer/play`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({})
        .expect(200);

      // Status automatically moves to IN_PROGRESS
      let dbTask = await fixture.prisma.task.findUniqueOrThrow({ where: { id: cycleTaskId } });
      expect(dbTask.status).toBe(TaskStatus.IN_PROGRESS);

      // Employee resubmits task
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${cycleTaskId}/submit`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ notes: 'Round 2: Added error logging and unit tests.' })
        .expect(200);

      expect(res.body.data.status).toBe(TaskStatus.IN_REVIEW);
      expect(res.body.data.roundNumber).toBe(2);

      dbTask = await fixture.prisma.task.findUniqueOrThrow({ where: { id: cycleTaskId } });
      expect(dbTask.status).toBe(TaskStatus.IN_REVIEW);
    });

    it('Scenario 17: Reviewer approves Round 2 -> Task moves to COMPLETED with 100% progress and rating', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${cycleTaskId}/approve`)
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .send({ feedback: 'All requirements satisfied. Approved.', rating: 5 })
        .expect(200);

      expect(res.body.data.status).toBe(TaskStatus.COMPLETED);

      const dbTask = await fixture.prisma.task.findUniqueOrThrow({ where: { id: cycleTaskId } });
      expect(dbTask.status).toBe(TaskStatus.COMPLETED);
      expect(dbTask.progress).toBe(100);
    });

    it('Scenario 18: GET /api/tasks/:id/reviews returns complete preserved review history for both rounds', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${cycleTaskId}/reviews`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(200);

      expect(res.body.data.length).toBe(2);
      expect(res.body.data[0].roundNumber).toBe(1);
      expect(res.body.data[0].outcome).toBe(TaskReviewOutcome.CHANGES_REQUESTED);
      expect(res.body.data[0].reviewer.id).toBe(fixture.managerDeptAId);

      expect(res.body.data[1].roundNumber).toBe(2);
      expect(res.body.data[1].outcome).toBe(TaskReviewOutcome.APPROVED);
      expect(res.body.data[1].rating).toBe(5);
    });
  });
}
