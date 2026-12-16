import request from 'supertest';

import type { Fixture } from './fixture';

export function registerEmployeeSelfServiceAccessEmp033PriyaSundaram(fixture: Fixture) {
  describe('Employee Self-Service Access (EMP033 - Priya Sundaram)', () => {
    let token: string;

    beforeAll(async () => {
      const res = await fixture.getAuthTokenForUserCode('EMP033');
      token = res.token;
    });

    it('should retrieve today’s attendance status and shift snapshot via /api/attendance/today', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/attendance/today')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeDefined();
    });

    it('should check active timer status via /api/tasks/timer/active', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/timer/active')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      // Priya has no active running timer today
      expect(res.body.data.isRunning).toBe(false);
    });

    it('should view personal assigned tasks via /api/tasks/my-tasks', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/my-tasks')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeDefined();
    });
  });
}
