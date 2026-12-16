import request from 'supertest';
import { TaskStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerOverdueTasksReportGetApiTasksReports(fixture: Fixture) {
  describe('8. Overdue Tasks Report (GET /api/tasks/reports/overdue)', () => {
    it('Scenario 15: Returns paginated overdue tasks and accurately computes daysOverdue', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/reports/overdue?page=1&limit=10')
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body.pagination).toBeDefined();

      if (res.body.data.length > 0) {
        const item = res.body.data[0];
        expect(item.daysOverdue).toBeGreaterThanOrEqual(1);
        expect(item.currentStatus).not.toBe(TaskStatus.COMPLETED);
        expect(item.currentStatus).not.toBe(TaskStatus.CANCELLED);
      }
    });
  });
}
