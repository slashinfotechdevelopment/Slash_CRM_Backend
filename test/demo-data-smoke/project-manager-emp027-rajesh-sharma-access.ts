import request from 'supertest';

import type { Fixture } from './fixture';

export function registerProjectManagerEmp027RajeshSharmaAccess(fixture: Fixture) {
  describe('Project Manager (EMP027 - Rajesh Sharma) Access', () => {
    let token: string;

    beforeAll(async () => {
      const res = await fixture.getAuthTokenForUserCode('EMP027');
      token = res.token;
    });

    it('should retrieve profile with PROJECT_MANAGER role via /api/auth/me', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.userCode).toBe('EMP027');
      expect(res.body.data.roles.some((r: any) => r.code === 'PROJECT_MANAGER')).toBe(true);
    });

    it('should view tasks via /api/tasks', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks?limit=20')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
    });

    it('should view attendance history via /api/attendance/history', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/attendance/history?limit=20')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThan(0);
    });
  });
}
