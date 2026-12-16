import request from 'supertest';

import type { Fixture } from './fixture';

export function registerAdminOrganizationDashboardGetApiTasksDashboard(fixture: Fixture) {
  describe('3. Admin / Organization Dashboard (GET /api/tasks/dashboard/organization)', () => {
    it('Scenario 6: Super Admin views organization-wide task metrics, department distribution, and trends', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/dashboard/organization')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      const data = res.body.data;
      expect(data.totalTasks).toBeGreaterThan(0);
      expect(data.departmentDistribution).toBeInstanceOf(Array);
      expect(data.trends.completionsLast30Days).toBeGreaterThanOrEqual(0);
      expect(data.timeTelemetry.totalWorkingSeconds).toBeGreaterThanOrEqual(0);
    });

    it('Scenario 7: Ordinary employee is rejected from organization dashboard (403 Forbidden)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/dashboard/organization')
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(403);

      expect(res.body.success).toBe(false);
    });
  });
}
