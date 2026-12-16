import request from 'supertest';

import type { Fixture } from './fixture';

export function registerUnauthenticatedAndIdorProtection(fixture: Fixture) {
  describe('1. Unauthenticated and IDOR Protection', () => {
    it('GET /api/users without token should return 401 Unauthorized', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/users')
        .expect(401);
      expect(res.body.success).toBe(false);
    });

    it('GET /api/users/:id with invalid token should return 401 Unauthorized', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/users/${fixture.superAdminId}`)
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);
      expect(res.body.success).toBe(false);
    });
  });
}
