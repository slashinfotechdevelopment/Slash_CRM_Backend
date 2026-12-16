import request from 'supertest';

import type { Fixture } from './fixture';

export function registerTodayStatusHistoryApiWithDataScopes(fixture: Fixture) {
  describe('4. Today Status & History API with Data Scopes', () => {
    it('4.1 should retrieve today’s attendance status for authenticated employee (200 OK)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/attendance/today')
        .set('Authorization', `Bearer ${fixture.employeeToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.date).toBe(fixture.todayStr);
      expect(res.body.data.hasActiveSession).toBe(false);
      expect(res.body.data.record).toBeDefined();
      expect(res.body.data.record.sessions.length).toBe(1);
    });

    it('4.2 should allow employee to retrieve their own attendance history (200 OK)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/attendance/history')
        .set('Authorization', `Bearer ${fixture.employeeToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.items).toBeDefined();
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.items[0].userId).toBe(fixture.employeeId);
    });

    it('4.3 should forbid employee with OWN scope from viewing another employee’s history (403 Forbidden)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/attendance/history?userId=${fixture.otherEmployeeId}`)
        .set('Authorization', `Bearer ${fixture.employeeToken}`);

      expect(res.status).toBe(403);
    });

    it('4.4 should allow Super Admin (DataScope.ALL) to view any employee’s history (200 OK)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/attendance/history?userId=${fixture.otherEmployeeId}`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.items).toBeDefined();
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.items[0].userId).toBe(fixture.otherEmployeeId);
    });
  });
}
