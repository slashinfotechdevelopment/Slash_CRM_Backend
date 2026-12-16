import request from 'supertest';

import type { Fixture } from './fixture';

export function registerEmptyDatasetHandling(fixture: Fixture) {
  describe('10. Empty Dataset Handling', () => {
    it('Scenario 18: Queries with non-matching filters return clean 0s and empty arrays', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/reports/summary?category=NON_EXISTENT_CATEGORY')
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.totalTasks).toBe(0);
      expect(res.body.data.completedTasks).toBe(0);
      expect(res.body.data.completionPercentage).toBe(0);
    });
  });
}
