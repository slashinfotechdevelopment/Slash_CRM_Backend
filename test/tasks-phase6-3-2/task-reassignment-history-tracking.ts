import request from 'supertest';
import { TaskStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerTaskReassignmentHistoryTracking(fixture: Fixture) {
  describe('5. Task Reassignment & History Tracking', () => {
    let reassignTaskId: string;

    beforeAll(async () => {
      const t = await fixture.createTestTaskDirect({
        title: 'Reassignment Test Task',
        description: 'Desc',
        createdById: fixture.adminDeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.IN_PROGRESS,
        startDate: new Date(),
      });
      reassignTaskId = t.id;
    });

    it('PATCH /api/tasks/:id/assign should atomically reassign task and record TaskAssignmentHistory', async () => {
      const res = await request(fixture.app.getHttpServer())
        .patch(`/api/tasks/${reassignTaskId}/assign`)
        .set('Authorization', `Bearer ${fixture.adminDeptAToken}`)
        .send({
          assigneeId: fixture.emp2DeptAId,
          reason: 'Workload rebalance for Sprint 3',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.assigneeId).toBe(fixture.emp2DeptAId);

      // Verify assignment history in DB
      const history = await fixture.prisma.taskAssignmentHistory.findFirst({
        where: { taskId: reassignTaskId, newAssigneeId: fixture.emp2DeptAId },
      });
      expect(history).toBeDefined();
      expect(history?.previousAssigneeId).toBe(fixture.emp1DeptAId);
      expect(history?.assignedById).toBe(fixture.adminDeptAId);
      expect(history?.reason).toBe('Workload rebalance for Sprint 3');
    });

    it('should update task department if reassigned to an employee in another department', async () => {
      const res = await request(fixture.app.getHttpServer())
        .patch(`/api/tasks/${reassignTaskId}/assign`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          assigneeId: fixture.emp3DeptBId, // In Dept B
          reason: 'Transferred project to Sales team',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.assigneeId).toBe(fixture.emp3DeptBId);
      expect(res.body.data.departmentId).toBe(fixture.deptBId); // Department automatically derived!
    });

    it('should reject reassignment if task is outside actor scope (enforces visibility check)', async () => {
      // Admin in Dept A attempts to reassign Emp 3 task in Dept B
      const res = await request(fixture.app.getHttpServer())
        .patch(`/api/tasks/${fixture.emp3DeptBTaskId}/assign`)
        .set('Authorization', `Bearer ${fixture.adminDeptAToken}`)
        .send({
          assigneeId: fixture.emp2DeptAId,
          reason: 'Unauthorized cross-department reassignment',
        })
        .expect(404);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Task not found');
    });
  });
}
