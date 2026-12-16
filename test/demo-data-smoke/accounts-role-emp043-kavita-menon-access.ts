import request from 'supertest';

import type { Fixture } from './fixture';

export function registerAccountsRoleEmp043KavitaMenonAccess(fixture: Fixture) {
  describe('Accounts Role (EMP043 - Kavita Menon) Access', () => {
    let token: string;

    beforeAll(async () => {
      const res = await fixture.getAuthTokenForUserCode('EMP043');
      token = res.token;
    });

    it('should retrieve profile with ACCOUNTS role via /api/auth/me', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.userCode).toBe('EMP043');
      expect(res.body.data.roles.some((r: any) => r.code === 'ACCOUNTS')).toBe(true);
    });

    it('should be FORBIDDEN (403) from deleting roles via /api/roles', async () => {
      await request(fixture.app.getHttpServer())
        .delete('/api/roles/non-existent-id')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });
  });
}
