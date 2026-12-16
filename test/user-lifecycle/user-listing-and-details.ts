import request from 'supertest';

import type { Fixture } from './fixture';

export function registerUserListingAndDetails(fixture: Fixture) {
  describe('4. User Listing and Details', () => {
    it('GET /api/users should list non-deleted users with pagination', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/users?page=1&limit=10')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.items)).toBe(true);
      expect(res.body.data.pagination).toBeDefined();
      expect(res.body.data.pagination.total).toBeGreaterThan(0);
    });

    it('GET /api/users/:id should return complete details of created user', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/users/${fixture.createdEmployeeId}`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(fixture.createdEmployeeId);
      expect(res.body.data.profile.designation).toBe('Senior Backend Engineer');
    });
  });
}
