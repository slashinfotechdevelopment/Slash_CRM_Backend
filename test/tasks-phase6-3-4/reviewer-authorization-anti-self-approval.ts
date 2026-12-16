import request from 'supertest';
import { TaskReviewOutcome, TaskStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerReviewerAuthorizationAntiSelfApproval(fixture: Fixture) {
  describe('3. Reviewer Authorization & Anti-Self-Approval', () => {
    it('Scenario 12: Assignee/submitter cannot approve their own review (Anti-Self-Approval: 403 Forbidden)', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Anti-Self-Approval Test Task',
        createdById: fixture.managerDeptAId,
        assigneeId: fixture.managerDeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.IN_REVIEW,
      });

      await fixture.prisma.taskReview.create({
        data: {
          taskId: task.id,
          roundNumber: 1,
          submitterId: fixture.managerDeptAId,
          outcome: TaskReviewOutcome.PENDING,
        },
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/approve`)
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .send({ feedback: 'Self approving' })
        .expect(403);

      expect(res.body.message).toContain('Anti-self-approval violation');
    });

    it('Scenario 13: Assignee/submitter cannot request changes on their own review (Anti-Self-Review: 403 Forbidden)', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Anti-Self-Review Test Task',
        createdById: fixture.managerDeptAId,
        assigneeId: fixture.managerDeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.IN_REVIEW,
      });

      await fixture.prisma.taskReview.create({
        data: {
          taskId: task.id,
          roundNumber: 1,
          submitterId: fixture.managerDeptAId,
          outcome: TaskReviewOutcome.PENDING,
        },
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/request-changes`)
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .send({ feedback: 'Changes on own review' })
        .expect(403);

      expect(res.body.message).toContain('Anti-self-approval violation');
    });

    it('Scenario 14: User without review permissions cannot approve reviews (403 Forbidden)', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Peer Review Authorization Test',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.IN_REVIEW,
      });

      await fixture.prisma.taskReview.create({
        data: {
          taskId: task.id,
          roundNumber: 1,
          submitterId: fixture.emp1DeptAId,
          outcome: TaskReviewOutcome.PENDING,
        },
      });

      // Employee 2 does not have tasks.approve permission
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/approve`)
        .set('Authorization', `Bearer ${fixture.emp2DeptAToken}`)
        .send({ feedback: 'Peer approval attempt' })
        .expect(403);

      expect(res.body.message).toBeDefined();
    });
  });
}
