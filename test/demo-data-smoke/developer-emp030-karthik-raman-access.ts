import request from 'supertest';

import type { Fixture } from './fixture';

export function registerDeveloperEmp030KarthikRamanAccess(fixture: Fixture) {
  describe('Developer (EMP030 - Karthik Raman) Access', () => {
    let token: string;

    beforeAll(async () => {
      const res = await fixture.getAuthTokenForUserCode('EMP030');
      token = res.token;
    });

    it('should retrieve profile with DEVELOPER role via /api/auth/me', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.userCode).toBe('EMP030');
      expect(res.body.data.roles.some((r: any) => r.code === 'DEVELOPER')).toBe(true);
    });

    it('should see the fixture task’s active running timer via /api/tasks/timer/active', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/timer/active')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.isRunning).toBe(true);
      expect(res.body.data.hasActiveTimer).toBe(true);
      expect(res.body.data.task.taskCode).toBe(fixture.demoData!.developerTaskCode);
      expect(res.body.data.entry.status).toBe('RUNNING');
    });

    it('should view assigned tasks via /api/tasks/my-tasks', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/my-tasks')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
      expect(res.body.data.some((t: { taskCode: string }) => t.taskCode === fixture.demoData!.developerTaskCode)).toBe(true);
    });

    it('should be FORBIDDEN (403) from creating users via /api/users', async () => {
      await request(fixture.app.getHttpServer())
        .post('/api/users')
        .set('Authorization', `Bearer ${token}`)
        .send({
          email: 'unauthorized.dev@testslash.com',
          name: 'Unauthorized User',
          phone: '+919999999999',
          userTypeCode: 'EMPLOYEE',
        })
        .expect(403);
    });
  });
}
