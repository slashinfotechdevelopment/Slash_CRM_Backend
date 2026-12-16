import request from 'supertest';

import type { Fixture } from './fixture';

export function registerHrRoleEmp037SunitaRaoAccess(fixture: Fixture) {
  describe('HR Role (EMP037 - Sunita Rao) Access', () => {
    let token: string;

    beforeAll(async () => {
      const res = await fixture.getAuthTokenForUserCode('EMP037');
      token = res.token;
    });

    it('should retrieve profile with HR role via /api/auth/me', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.userCode).toBe('EMP037');
      expect(res.body.data.roles.some((r: any) => r.code === 'HR')).toBe(true);
    });

    it('should view employee directory via /api/users', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/users?limit=20')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThan(0);
    });

    it('should view attendance history via /api/attendance/history', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/attendance/history?limit=20')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThan(0);
    });

    it('should be FORBIDDEN (403) from creating system roles via /api/roles', async () => {
      await request(fixture.app.getHttpServer())
        .post('/api/roles')
        .set('Authorization', `Bearer ${token}`)
        .send({ code: 'UNAUTHORIZED_ROLE', name: 'Unauthorized Role' })
        .expect(403);
    });
  });
}
