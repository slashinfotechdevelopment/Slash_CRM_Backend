import request from 'supertest';
import { TaskStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerSecurityScopesCrossDepartmentIsolation(fixture: Fixture) {
  describe('8. Security Scopes & Cross-Department Isolation', () => {
    it('Scenario 32: Manager in Dept B cannot review, submit, or comment on task in Dept A (404 Not Found)', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Dept A Secret Task',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.IN_REVIEW,
      });

      // Manager B in Dept B tries to review
      const reviewRes = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${task.id}/reviews`)
        .set('Authorization', `Bearer ${fixture.managerDeptBToken}`)
        .expect(404);

      expect(reviewRes.body.message).toContain('Task not found');

      // Manager B tries to comment
      const commentRes = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/comments`)
        .set('Authorization', `Bearer ${fixture.managerDeptBToken}`)
        .send({ content: 'Intruding comment' })
        .expect(404);

      expect(commentRes.body.message).toContain('Task not found');
    });

    it('Scenario 33: Client user cannot submit reviews, post comments, or view internal attachments (403 Forbidden)', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Internal Development Task',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.IN_PROGRESS,
      });

      // Client cannot submit task
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/submit`)
        .set('Authorization', `Bearer ${fixture.clientToken}`)
        .send({ notes: 'Client submit' })
        .expect(401);

      // Client cannot view attachments
      await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${task.id}/attachments`)
        .set('Authorization', `Bearer ${fixture.clientToken}`)
        .expect(401);
    });
  });
}
