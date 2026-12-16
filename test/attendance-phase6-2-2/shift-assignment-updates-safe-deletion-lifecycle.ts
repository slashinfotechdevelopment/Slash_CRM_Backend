import request from 'supertest';

import type { Fixture } from './fixture';

export function registerShiftAssignmentUpdatesSafeDeletionLifecycle(fixture: Fixture) {
  describe('4. Shift Assignment Updates & Safe Deletion Lifecycle', () => {
    it('4.1 should reject updating assignment if new interval overlaps with another assignment (409 Conflict)', async () => {
      // Try to extend assignment 2 backwards into assignment 1 range (Nov 10)
      const res = await request(fixture.app.getHttpServer())
        .patch(`/api/attendance/shifts/assignments/${fixture.assignmentId2}`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          startDate: '2026-11-10',
          endDate: '2026-11-30',
        });

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/overlaps with existing assignment/i);
    });

    it('4.2 should update assignment date range when no overlap exists (200)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .patch(`/api/attendance/shifts/assignments/${fixture.assignmentId2}`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          startDate: '2026-11-18',
          endDate: '2026-11-28',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(fixture.assignmentId2);
    });

    it('4.3 should reject deleting shift definition while assigned to an employee (400)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .delete(`/api/attendance/shifts/${fixture.createdShiftId}`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`);

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/currently assigned/i);
    });

    it('4.4 should delete shift assignments (200)', async () => {
      const res1 = await request(fixture.app.getHttpServer())
        .delete(`/api/attendance/shifts/assignments/${fixture.assignmentId1}`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`);
      expect(res1.status).toBe(200);

      const res2 = await request(fixture.app.getHttpServer())
        .delete(`/api/attendance/shifts/assignments/${fixture.assignmentId2}`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`);
      expect(res2.status).toBe(200);
    });

    it('4.5 should delete unassigned shift definition (200)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .delete(`/api/attendance/shifts/${fixture.createdShiftId}`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`);

      expect(res.status).toBe(200);

      const check = await fixture.prisma.shiftDefinition.findUnique({
        where: { id: fixture.createdShiftId },
      });
      expect(check).toBeNull();
    });
  });
}
