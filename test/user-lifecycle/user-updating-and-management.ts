import request from 'supertest';

import type { Fixture } from './fixture';

export function registerUserUpdatingAndManagement(fixture: Fixture) {
  describe('5. User Updating and Management', () => {
    it('PATCH /api/users/:id should update name and designation', async () => {
      const res = await request(fixture.app.getHttpServer())
        .patch(`/api/users/${fixture.createdEmployeeId}`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          name: 'Updated E2E Employee',
          profile: { designation: 'Lead Backend Engineer' },
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Updated E2E Employee');
      expect(res.body.data.profile.designation).toBe('Lead Backend Engineer');
    });

    it('PUT /api/users/:id/roles should replace user roles', async () => {
      const res = await request(fixture.app.getHttpServer())
        .put(`/api/users/${fixture.createdEmployeeId}/roles`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ roles: ['HR'] })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.roles.some((r: any) => r.code === 'HR')).toBe(true);
    });

    it('PUT /api/users/:id/departments should replace departments with exactly one primary', async () => {
      const res = await request(fixture.app.getHttpServer())
        .put(`/api/users/${fixture.createdEmployeeId}/departments`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          departments: [{ code: 'DEVELOPMENT', isPrimary: true }],
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.departments[0].code).toBe('DEVELOPMENT');
      expect(res.body.data.departments[0].isPrimary).toBe(true);
    });

    it('PUT /api/users/:id/permissions should set direct permission overrides', async () => {
      const res = await request(fixture.app.getHttpServer())
        .put(`/api/users/${fixture.createdEmployeeId}/permissions`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          permissions: [
            {
              code: 'leads.view',
              effect: 'ALLOW',
              dataScope: 'DEPARTMENT',
              reason: 'Department view override',
            },
          ],
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.permissions[0].code).toBe('leads.view');
      expect(res.body.data.permissions[0].effect).toBe('ALLOW');
      expect(res.body.data.permissions[0].dataScope).toBe('DEPARTMENT');
    });

    it('GET /api/users/:id/permissions should resolve effective permissions', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/users/${fixture.createdEmployeeId}/permissions`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.permissions)).toBe(true);
      const leadView = res.body.data.permissions.find((p: any) => p.code === 'leads.view');
      expect(leadView).toBeDefined();
      expect(leadView.source).toBe('USER_OVERRIDE');
      expect(leadView.dataScope).toBe('DEPARTMENT');
    });
  });
}
