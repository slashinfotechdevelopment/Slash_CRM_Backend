import request from 'supertest';

import type { Fixture } from './fixture';

export function registerAdminA001VikramSinghalAccess(fixture: Fixture) {
  describe('Admin (A001 - Vikram Singhal) Access', () => {
    let token: string;

    beforeAll(async () => {
      const res = await fixture.getAuthTokenForUserCode('A001');
      token = res.token;
    });

    it('should retrieve profile with ADMIN role via /api/auth/me', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.userCode).toBe('A001');
      expect(res.body.data.userType.code).toBe('EMPLOYEE');
      expect(res.body.data.roles.some((r: any) => r.code === 'ADMIN')).toBe(true);
    });

    it('should retrieve users list via /api/users', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/users?limit=50')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThan(0);
    });
  });
}
