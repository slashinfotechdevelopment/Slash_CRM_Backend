import request from 'supertest';

import type { Fixture } from './fixture';

export function registerDepartmentLevelDataIsolation(fixture: Fixture) {
  describe('Department-Level Data Isolation', () => {
    let devToken: string;

    beforeAll(async () => {
      // EMP030 is in DEVELOPMENT department
      const res = await fixture.getAuthTokenForUserCode('EMP030');
      devToken = res.token;
    });

    it('should see development department tasks when querying /api/tasks', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks')
        .set('Authorization', `Bearer ${devToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      const tasks = res.body.data;
      expect(tasks.length).toBeGreaterThan(0);
      // All returned tasks must belong to DEVELOPMENT department
      for (const t of tasks) {
        expect(t.department.code).toBe('DEVELOPMENT');
      }
    });
  });
}
