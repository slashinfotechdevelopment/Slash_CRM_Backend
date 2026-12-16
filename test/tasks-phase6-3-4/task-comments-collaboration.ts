import request from 'supertest';
import { TaskStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerTaskCommentsCollaboration(fixture: Fixture) {
  describe('6. Task Comments & Collaboration', () => {
    let commentTaskId: string;
    let parentCommentId: string;

    beforeAll(async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Task for Comments Collaboration',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.IN_PROGRESS,
      });
      commentTaskId = task.id;
    });

    it('Scenario 21: Authorized user adds a collaboration comment', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${commentTaskId}/comments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ content: 'Starting implementation on user authentication flow.' })
        .expect(201);

      expect(res.body.data.content).toBe('Starting implementation on user authentication flow.');
      expect(res.body.data.user.id).toBe(fixture.emp1DeptAId);
      parentCommentId = res.body.data.id;
    });

    it('Scenario 22: Threaded reply using parentId links comments together', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${commentTaskId}/comments`)
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .send({
          content: 'Make sure to follow OAuth2 spec for session refresh.',
          parentId: parentCommentId,
        })
        .expect(201);

      expect(res.body.data.parentId).toBe(parentCommentId);
    });

    it('Scenario 23: Comment author edits comment -> content updated, isEdited true, originalContent preserved', async () => {
      const res = await request(fixture.app.getHttpServer())
        .patch(`/api/tasks/${commentTaskId}/comments/${parentCommentId}`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ content: 'Starting implementation on OAuth2 authentication flow (Updated).' })
        .expect(200);

      expect(res.body.data.content).toContain('(Updated)');
      expect(res.body.data.isEdited).toBe(true);
      expect(res.body.data.originalContent).toBe('Starting implementation on user authentication flow.');
    });

    it('Scenario 24: Non-author cannot edit comment (403 Forbidden)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .patch(`/api/tasks/${commentTaskId}/comments/${parentCommentId}`)
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .send({ content: 'Malicious modification' })
        .expect(403);

      expect(res.body.message).toContain('You can only edit your own comments');
    });

    it('Scenario 25: Author or admin soft-deletes comment -> comment excluded from listing', async () => {
      // Delete child comment
      const childComment = await fixture.prisma.taskComment.findFirstOrThrow({
        where: { taskId: commentTaskId, parentId: parentCommentId },
      });

      await request(fixture.app.getHttpServer())
        .delete(`/api/tasks/${commentTaskId}/comments/${childComment.id}`)
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .expect(200);

      // Verify not returned in listing
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${commentTaskId}/comments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(200);

      const ids = res.body.data.map((c: any) => c.id);
      expect(ids).not.toContain(childComment.id);
    });

    it('Scenario 26: Client account blocked from internal comments', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${commentTaskId}/comments`)
        .set('Authorization', `Bearer ${fixture.clientToken}`)
        .send({ content: 'Client internal note', isInternal: true })
        .expect(401);

      expect(res.body.message).toBeDefined();
    });
  });
}
