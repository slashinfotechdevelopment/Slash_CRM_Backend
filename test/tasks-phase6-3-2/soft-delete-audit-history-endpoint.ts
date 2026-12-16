import request from 'supertest';
import { TaskStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerSoftDeleteAuditHistoryEndpoint(fixture: Fixture) {
  describe('6. Soft Delete & Audit History Endpoint', () => {
    let historyTaskId: string;

    beforeAll(async () => {
      const t = await fixture.createTestTaskDirect({
        title: 'History Inspection Task',
        description: 'Desc',
        createdById: fixture.adminDeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        startDate: new Date(),
      });
      historyTaskId = t.id;

      await fixture.prisma.taskAssignmentHistory.create({
        data: {
          taskId: historyTaskId,
          previousAssigneeId: null,
          newAssigneeId: fixture.emp1DeptAId,
          assignedById: fixture.adminDeptAId,
          reason: 'Initial assignment',
        },
      });

      await fixture.prisma.taskStatusHistory.create({
        data: {
          taskId: historyTaskId,
          previousStatus: null,
          newStatus: TaskStatus.TODO,
          changedById: fixture.adminDeptAId,
          comment: 'Initial status',
        },
      });
    });

    it('GET /api/tasks/:id/history should return assignment, status, and activity history', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${historyTaskId}/history`)
        .set('Authorization', `Bearer ${fixture.adminDeptAToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.taskId).toBe(historyTaskId);
      expect(res.body.data.assignmentHistory.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.statusHistory.length).toBeGreaterThanOrEqual(1);
    });

    it('DELETE /api/tasks/:id should soft-delete the task', async () => {
      const res = await request(fixture.app.getHttpServer())
        .delete(`/api/tasks/${historyTaskId}`)
        .set('Authorization', `Bearer ${fixture.adminDeptAToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);

      // Verify task cannot be queried anymore
      await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${historyTaskId}`)
        .set('Authorization', `Bearer ${fixture.adminDeptAToken}`)
        .expect(404);

      // Verify task still exists in DB with deletedAt timestamp
      const dbTask = await fixture.prisma.task.findUnique({ where: { id: historyTaskId } });
      expect(dbTask).toBeDefined();
      expect(dbTask?.deletedAt).not.toBeNull();
    });
  });
}
