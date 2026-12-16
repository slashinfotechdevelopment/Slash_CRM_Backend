import request from 'supertest';

import type { Fixture } from './fixture';

export function registerManagerTeamDashboardGetApiTasksDashboard(fixture: Fixture) {
  describe('2. Manager Team Dashboard (GET /api/tasks/dashboard/team)', () => {
    it('Scenario 3: Manager in Dept A views Dept A team metrics and employee distributions', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/dashboard/team')
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      const data = res.body.data;
      expect(data.totalTasks).toBeGreaterThan(0);
      expect(data.employeeDistribution).toBeInstanceOf(Array);
      expect(data.statusCounts).toBeDefined();
      expect(data.priorityCounts).toBeDefined();
    });

    it('Scenario 4: Cross-Department Isolation - Manager in Dept B cannot view Dept A tasks', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/dashboard/team')
        .set('Authorization', `Bearer ${fixture.managerDeptBToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      // Dept B has 0 tasks created so totalTasks should be 0
      expect(res.body.data.totalTasks).toBe(0);
      expect(res.body.data.employeeDistribution.length).toBe(0);
    });

    it('Scenario 5: Actor with OWN scope is rejected from accessing team dashboard (403 Forbidden)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/dashboard/team')
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(403);

      expect(res.body.success).toBe(false);
      expect(res.body.message.toLowerCase()).toContain('scope');
    });
  });
}
