import request from 'supertest';

import type { Fixture } from './fixture';

export function registerClientCli001AlokVermaAccessIsolation(fixture: Fixture) {
  describe('Retired CLIENT identity isolation', () => {
    let token: string;

    beforeAll(async () => {
      const res = await fixture.getAuthTokenForUserCode('CLI001');
      token = res.token;
    });

    it('rejects the retired identity on the profile route', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);

      expect(res.body).toMatchObject({ success: false, message: expect.any(String) });
      expect(res.body).not.toHaveProperty('data');
    });

    it('should be UNAUTHORIZED (401) from listing internal CRM users via /api/users', async () => {
      await request(fixture.app.getHttpServer())
        .get('/api/users')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
    });

    it('should be UNAUTHORIZED (401) from accessing internal tasks list via /api/tasks', async () => {
      await request(fixture.app.getHttpServer())
        .get('/api/tasks')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
    });

    it('should be UNAUTHORIZED (401) from accessing system roles via /api/roles', async () => {
      await request(fixture.app.getHttpServer())
        .get('/api/roles')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
    });

    it('should be UNAUTHORIZED (401) from accessing employee attendance via /api/attendance/today', async () => {
      await request(fixture.app.getHttpServer())
        .get('/api/attendance/today')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
    });
  });
}
