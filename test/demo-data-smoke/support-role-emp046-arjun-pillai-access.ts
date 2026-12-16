import request from 'supertest';

import type { Fixture } from './fixture';

export function registerSupportRoleEmp046ArjunPillaiAccess(fixture: Fixture) {
  describe('Support Role (EMP046 - Arjun Pillai) Access', () => {
    let token: string;

    beforeAll(async () => {
      const res = await fixture.getAuthTokenForUserCode('EMP046');
      token = res.token;
    });

    it('should retrieve profile with SUPPORT role via /api/auth/me', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.userCode).toBe('EMP046');
      expect(res.body.data.roles.some((r: any) => r.code === 'SUPPORT')).toBe(true);
    });

    it('should view attendance records via /api/attendance/today', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/attendance/today')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
    });

    it('should be FORBIDDEN (403) from creating users via /api/users', async () => {
      await request(fixture.app.getHttpServer())
        .post('/api/users')
        .set('Authorization', `Bearer ${token}`)
        .send({
          email: 'support.illegal@testslash.com',
          name: 'Support Illegal User',
          phone: '+919988776644',
          userTypeCode: 'EMPLOYEE',
        })
        .expect(403);
    });
  });
}
