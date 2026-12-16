import request from 'supertest';

import type { Fixture } from './fixture';

export function registerTagTaxonomyManagementTasksManageTags(fixture: Fixture) {
  describe('8. Tag Taxonomy Management (tasks.manage_tags)', () => {
    let createdTagId: string;

    it('should reject tag creation by an employee without tasks.manage_tags', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/tasks/tags')
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ name: 'unauthorized_tag' })
        .expect(403);

      expect(res.body.success).toBe(false);
    });

    it('should allow Super Admin / user with tasks.manage_tags to create a tag', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/tasks/tags')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ name: 'infra_core', color: '#10B981' })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('infra_core');
      expect(res.body.data.color).toBe('#10B981');
      createdTagId = res.body.data.id;
    });

    it('should list all tags with GET /api/tasks/tags', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/tags')
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      const names = res.body.data.map((t: any) => t.name);
      expect(names).toContain('infra_core');
    });

    it('should allow deletion of a tag with DELETE /api/tasks/tags/:id', async () => {
      const res = await request(fixture.app.getHttpServer())
        .delete(`/api/tasks/tags/${createdTagId}`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
    });
  });
}
