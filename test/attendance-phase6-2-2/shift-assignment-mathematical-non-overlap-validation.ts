import request from 'supertest';

import type { Fixture } from './fixture';

export function registerShiftAssignmentMathematicalNonOverlapValidation(fixture: Fixture) {
  describe('2. Shift Assignment & Mathematical Non-Overlap Validation', () => {
    it('2.1 should reject employee without manage_shifts permission from assigning shifts (403)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/shifts/assign')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({
          userId: fixture.employeeId,
          shiftDefinitionId: fixture.createdShiftId,
          startDate: '2026-11-01',
          endDate: '2026-11-15',
        });

      expect(res.status).toBe(403);
    });

    it('2.2 should assign shift to employee for date range [2026-11-01 to 2026-11-15] (201)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/shifts/assign')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          userId: fixture.employeeId,
          shiftDefinitionId: fixture.createdShiftId,
          startDate: '2026-11-01',
          endDate: '2026-11-15',
        });

      expect(res.status).toBe(201);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.userId).toBe(fixture.employeeId);
      expect(res.body.data.shiftDefinitionId).toBe(fixture.createdShiftId);

      fixture.assignmentId1 = res.body.data.id;
    });

    it('2.3 should reject candidate assignment overlapping with right side: [2026-11-10 to 2026-11-20] (409 Conflict)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/shifts/assign')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          userId: fixture.employeeId,
          shiftDefinitionId: fixture.secondaryShiftId,
          startDate: '2026-11-10',
          endDate: '2026-11-20',
        });

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/overlaps with existing assignment/i);
    });

    it('2.4 should reject candidate assignment overlapping with left side: [2026-10-25 to 2026-11-05] (409 Conflict)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/shifts/assign')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          userId: fixture.employeeId,
          shiftDefinitionId: fixture.secondaryShiftId,
          startDate: '2026-10-25',
          endDate: '2026-11-05',
        });

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/overlaps with existing assignment/i);
    });

    it('2.5 should reject candidate assignment completely enclosing existing: [2026-10-20 to 2026-11-30] (409 Conflict)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/shifts/assign')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          userId: fixture.employeeId,
          shiftDefinitionId: fixture.secondaryShiftId,
          startDate: '2026-10-20',
          endDate: '2026-11-30',
        });

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/overlaps with existing assignment/i);
    });

    it('2.6 should reject candidate open-ended assignment starting within existing range: [2026-11-05 to null] (409 Conflict)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/shifts/assign')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          userId: fixture.employeeId,
          shiftDefinitionId: fixture.secondaryShiftId,
          startDate: '2026-11-05',
        });

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/overlaps with existing assignment/i);
    });

    it('2.7 should successfully assign adjacent non-overlapping shift: [2026-11-16 to 2026-11-30] (201)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/shifts/assign')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          userId: fixture.employeeId,
          shiftDefinitionId: fixture.secondaryShiftId,
          startDate: '2026-11-16',
          endDate: '2026-11-30',
        });

      expect(res.status).toBe(201);
      expect(res.body.data.id).toBeDefined();
      fixture.assignmentId2 = res.body.data.id;
    });

    it('2.8 should resolve effective shift for dates within respective intervals', async () => {
      // Date inside first interval (Nov 10)
      const res1 = await request(fixture.app.getHttpServer())
        .get(`/api/attendance/shifts/effective/${fixture.employeeId}?date=2026-11-10`)
        .set('Authorization', `Bearer ${fixture.employeeToken}`);

      expect(res1.status).toBe(200);
      expect(res1.body.data).toBeDefined();
      expect(res1.body.data.shiftDefinition.code).toBe('E2E_GEN_SHIFT');

      // Date inside second interval (Nov 20)
      const res2 = await request(fixture.app.getHttpServer())
        .get(`/api/attendance/shifts/effective/${fixture.employeeId}?date=2026-11-20`)
        .set('Authorization', `Bearer ${fixture.employeeToken}`);

      expect(res2.status).toBe(200);
      expect(res2.body.data).toBeDefined();
      expect(res2.body.data.shiftDefinition.code).toBe('E2E_NIGHT_SHIFT');

      // Date outside any interval (Dec 15)
      const res3 = await request(fixture.app.getHttpServer())
        .get(`/api/attendance/shifts/effective/${fixture.employeeId}?date=2026-12-15`)
        .set('Authorization', `Bearer ${fixture.employeeToken}`);

      expect(res3.status).toBe(200);
      expect(res3.body.data).toBeNull();
    });
  });
}
