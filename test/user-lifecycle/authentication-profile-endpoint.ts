import request from 'supertest';

import type { Fixture } from './fixture';

export function registerAuthenticationProfileEndpoint(fixture: Fixture) {
  describe('2. Authentication Profile Endpoint', () => {
    it('GET /api/auth/me should return authenticated Super Admin profile and permissions', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(fixture.superAdminId);
      expect(res.body.data.userType.code).toBe('SUPER_ADMIN');
      expect(Array.isArray(res.body.data.permissions)).toBe(true);
      expect(res.body.data.permissions.length).toBeGreaterThan(0);
    });
  });
}
