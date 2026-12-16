import request from 'supertest';

import type { Fixture } from './fixture';

export function registerEmployeeTaskPerformanceReportGetApiTasks(fixture: Fixture) {
  describe('7. Employee Task Performance Report (GET /api/tasks/reports/employee-performance)', () => {
    it('Scenario 13: Returns factual metrics per employee without subjective scoring', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/reports/employee-performance')
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeInstanceOf(Array);
      const empReport = res.body.data.find((e: any) => e.employee.id === fixture.emp1DeptAId);
      expect(empReport).toBeDefined();
      expect(empReport.assignedTaskCount).toBeGreaterThanOrEqual(1);
      expect(empReport.totalTrackedHours).toBeGreaterThanOrEqual(0);
      expect(empReport.completionPercentage).toBeGreaterThanOrEqual(0);
    });

    it('Scenario 14: Employee with OWN scope is rejected from performance reports (403 Forbidden)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/reports/employee-performance')
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(403);

      expect(res.body.success).toBe(false);
    });
  });
}
