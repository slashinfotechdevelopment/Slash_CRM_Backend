import request from 'supertest';

import type { Fixture } from './fixture';

export function registerEmployeeDataScopeSelfViewPermissions(fixture: Fixture) {
  describe('3. Employee Data Scope & Self-View Permissions', () => {
    it('3.1 should allow employee to view their own shift assignments via /my-assignments (200)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/attendance/shifts/my-assignments')
        .set('Authorization', `Bearer ${fixture.employeeToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBe(2);
      expect(res.body.data[0].userId).toBe(fixture.employeeId);
    });

    it('3.2 should forbid employee with OWN scope from viewing another employee’s assignments (403)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/attendance/shifts/assignments/${fixture.otherEmployeeId}`)
        .set('Authorization', `Bearer ${fixture.employeeToken}`);

      expect(res.status).toBe(403);
    });

    it('3.3 should allow Super Admin (DataScope.ALL) to view any employee’s assignments (200)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/attendance/shifts/assignments/${fixture.employeeId}`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBe(2);
    });
  });
}
