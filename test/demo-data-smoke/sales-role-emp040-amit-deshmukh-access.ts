import request from 'supertest';

import type { Fixture } from './fixture';

export function registerSalesRoleEmp040AmitDeshmukhAccess(fixture: Fixture) {
  describe('Sales Role (EMP040 - Amit Deshmukh) Access', () => {
    let token: string;

    beforeAll(async () => {
      const res = await fixture.getAuthTokenForUserCode('EMP040');
      token = res.token;
    });

    it('should retrieve profile with SALES role via /api/auth/me', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.userCode).toBe('EMP040');
      expect(res.body.data.roles.some((r: any) => r.code === 'SALES')).toBe(true);
    });

    it('should be FORBIDDEN (403) from creating users via /api/users', async () => {
      await request(fixture.app.getHttpServer())
        .post('/api/users')
        .set('Authorization', `Bearer ${token}`)
        .send({
          email: 'sales.illegal@testslash.com',
          name: 'Sales Illegal User',
          phone: '+919988776655',
          userTypeCode: 'EMPLOYEE',
        })
        .expect(403);
    });

    it('should be FORBIDDEN (403) from creating system roles via /api/roles', async () => {
      await request(fixture.app.getHttpServer())
        .post('/api/roles')
        .set('Authorization', `Bearer ${token}`)
        .send({ code: 'SALES_CUSTOM_ROLE', name: 'Sales Custom' })
        .expect(403);
    });
  });
}
