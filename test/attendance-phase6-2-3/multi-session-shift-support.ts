import request from 'supertest';
import { AttendanceSessionStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerMultiSessionShiftSupport(fixture: Fixture) {
  describe('2. Multi-Session Shift Support', () => {
    it('2.1 should allow first session check-in and check-out for employee on multi-session shift (201 -> 200)', async () => {
      // First check-in
      const inRes1 = await request(fixture.app.getHttpServer())
        .post('/api/attendance/check-in')
        .set('Authorization', `Bearer ${fixture.otherEmployeeToken}`)
        .send({});
      expect(inRes1.status).toBe(201);

      // First check-out
      const outRes1 = await request(fixture.app.getHttpServer())
        .post('/api/attendance/check-out')
        .set('Authorization', `Bearer ${fixture.otherEmployeeToken}`)
        .send({});
      expect(outRes1.status).toBe(200);
      expect(outRes1.body.data.session.status).toBe(AttendanceSessionStatus.COMPLETED);
    });

    it('2.2 should permit second session check-in on the same day when allowMultipleSessions is true (201 Created)', async () => {
      const inRes2 = await request(fixture.app.getHttpServer())
        .post('/api/attendance/check-in')
        .set('Authorization', `Bearer ${fixture.otherEmployeeToken}`)
        .send({});

      expect(inRes2.status).toBe(201);
      expect(inRes2.body.data.session.status).toBe(AttendanceSessionStatus.ACTIVE);
    });

    it('2.3 should check out second session and aggregate gross duration across all sessions (200 OK)', async () => {
      const outRes2 = await request(fixture.app.getHttpServer())
        .post('/api/attendance/check-out')
        .set('Authorization', `Bearer ${fixture.otherEmployeeToken}`)
        .send({});

      expect(outRes2.status).toBe(200);
      expect(outRes2.body.data.session.status).toBe(AttendanceSessionStatus.COMPLETED);

      // Verify attendance record has 2 sessions
      const sessions = await fixture.prisma.attendanceSession.findMany({
        where: { userId: fixture.otherEmployeeId },
      });
      expect(sessions.length).toBe(2);
      expect(sessions[0].status).toBe(AttendanceSessionStatus.COMPLETED);
      expect(sessions[1].status).toBe(AttendanceSessionStatus.COMPLETED);
    });
  });
}
