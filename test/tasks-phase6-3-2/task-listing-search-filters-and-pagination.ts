import request from 'supertest';
import { TaskPriority, TaskStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerTaskListingSearchFiltersAndPagination(fixture: Fixture) {
  describe('2. Task Listing, Search, Filters, and Pagination', () => {
    it('GET /api/tasks should return paginated list within user scope', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks?page=1&limit=10')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.meta).toBeDefined();
      expect(res.body.meta.page).toBe(1);
      expect(res.body.meta.limit).toBe(10);
    });

    it('GET /api/tasks/my-tasks should return both assigned tasks and unassigned drafts created by the actor', async () => {
      // Create an unassigned draft created by emp1
      const draftTask = await fixture.createTestTaskDirect({
        title: 'Emp 1 Unassigned Draft',
        createdById: fixture.emp1DeptAId,
        assigneeId: null, // Unassigned!
        departmentId: fixture.deptAId,
      });

      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/my-tasks')
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      const taskIds = res.body.data.map((t: any) => t.id);
      expect(taskIds).toContain(draftTask.id);

      for (const t of res.body.data) {
        const isAssignedToMe = t.assigneeId === fixture.emp1DeptAId;
        const isMyDraft = t.createdById === fixture.emp1DeptAId && t.assigneeId === null;
        expect(isAssignedToMe || isMyDraft).toBe(true);
      }
    });

    it('should support searching tasks by keyword', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks?search=unit tests')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data[0].title).toContain('Employee self created task');
    });

    it('should support filtering tasks by status and priority', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/tasks?status=${TaskStatus.TODO}&priority=${TaskPriority.HIGH}`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      for (const t of res.body.data) {
        expect(t.status).toBe(TaskStatus.TODO);
        expect(t.priority).toBe(TaskPriority.HIGH);
      }
    });

    it('should support filtering tasks by category, department, and creator', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/tasks?category=GENERAL&departmentId=${fixture.deptAId}&createdById=${fixture.emp1DeptAId}`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      for (const t of res.body.data) {
        expect(t.category).toBe('GENERAL');
        expect(t.departmentId).toBe(fixture.deptAId);
        expect(t.createdById).toBe(fixture.emp1DeptAId);
      }
    });

    it('should support sorting tasks by title in both asc and desc orders', async () => {
      const resAsc = await request(fixture.app.getHttpServer())
        .get('/api/tasks?sortBy=title&sortOrder=asc&limit=10')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(200);

      expect(resAsc.body.success).toBe(true);
      const titlesAsc = resAsc.body.data.map((t: any) => t.title.toLowerCase());
      for (let i = 0; i < titlesAsc.length - 1; i++) {
        expect(titlesAsc[i].localeCompare(titlesAsc[i + 1]) <= 0).toBe(true);
      }

      const resDesc = await request(fixture.app.getHttpServer())
        .get('/api/tasks?sortBy=title&sortOrder=desc&limit=10')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(200);

      expect(resDesc.body.success).toBe(true);
      const titlesDesc = resDesc.body.data.map((t: any) => t.title.toLowerCase());
      for (let i = 0; i < titlesDesc.length - 1; i++) {
        expect(titlesDesc[i].localeCompare(titlesDesc[i + 1]) >= 0).toBe(true);
      }
    });
  });
}
