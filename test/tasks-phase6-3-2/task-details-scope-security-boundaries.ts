import request from 'supertest';

import type { Fixture } from './fixture';

export function registerTaskDetailsScopeSecurityBoundaries(fixture: Fixture) {
  describe('3. Task Details & Scope Security Boundaries', () => {
    beforeAll(async () => {
      // Create a task for Emp 1
      const t1 = await fixture.createTestTaskDirect({
        title: 'Emp 1 Private Task',
        description: 'Desc',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        startDate: new Date(),
      });
      fixture.emp1TaskId = t1.id;

      // Create a task for Emp 3 in Dept B
      const t3 = await fixture.createTestTaskDirect({
        title: 'Emp 3 Dept B Task',
        description: 'Desc',
        createdById: fixture.emp3DeptBId,
        assigneeId: fixture.emp3DeptBId,
        departmentId: fixture.deptBId,
        startDate: new Date(),
      });
      fixture.emp3DeptBTaskId = t3.id;
    });

    it('GET /api/tasks/:id should return complete task details for authorized user', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${fixture.emp1TaskId}`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(fixture.emp1TaskId);
      expect(res.body.data.createdByUser).toBeDefined();
      expect(res.body.data.assignee).toBeDefined();
      expect(res.body.data.department).toBeDefined();
    });

    it('should NOT allow Employee 2 to view Employee 1 task under OWN scope', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${fixture.emp1TaskId}`)
        .set('Authorization', `Bearer ${fixture.emp2DeptAToken}`)
        .expect(404);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Task not found');
    });

    it('should NOT allow Admin in Dept A to view task in Dept B under DEPARTMENT scope', async () => {
      // Admin in Dept A querying Emp 3 Dept B task
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${fixture.emp3DeptBTaskId}`)
        .set('Authorization', `Bearer ${fixture.adminDeptAToken}`)
        .expect(404);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Task not found');
    });

    it('CEILING BYPASS TEST: Admin cannot view private Super Admin task even if Admin created it', async () => {
      // Admin creates task assigned to Super Admin
      const saTask = await fixture.createTestTaskDirect({
        title: 'Private Super Admin Task',
        description: 'Top secret executive roadmap',
        createdById: fixture.adminDeptAId, // Admin created it!
        assigneeId: fixture.superAdminId,  // Assigned to Super Admin!
        departmentId: fixture.deptAId,
        startDate: new Date(),
      });

      // Admin tries to view it
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${saTask.id}`)
        .set('Authorization', `Bearer ${fixture.adminDeptAToken}`)
        .expect(404);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Task not found');
    });
  });
}
