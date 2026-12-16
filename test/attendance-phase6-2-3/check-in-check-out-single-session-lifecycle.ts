import request from 'supertest';
import { AttendanceSessionStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerCheckInCheckOutSingleSessionLifecycle(fixture: Fixture) {
  describe('1. Check-in, Check-out & Single-Session Lifecycle', () => {
    it('1.1 should check in successfully for the employee (201 Created)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/check-in')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({ location: 'Office Room 101' });

      expect(res.status).toBe(201);
      expect(res.body.data.session).toBeDefined();
      expect(res.body.data.session.status).toBe(AttendanceSessionStatus.ACTIVE);
      expect(res.body.data.session.rawCheckInAt).toBeDefined();
      expect(res.body.data.session.checkInAt).toBeDefined();
      expect(res.body.data.record).toBeDefined();
      expect(res.body.data.record.attendanceDate).toBe(fixture.todayStr);

      // Verify record snapshots in database
      const dbRecord = await fixture.prisma.attendanceRecord.findUnique({
        where: { id: res.body.data.record.id },
      });
      expect(dbRecord).toBeDefined();
      expect(dbRecord!.allowMultipleSessionsSnapshot).toBe(false);
      expect(dbRecord!.shiftDefinitionId).toBe(fixture.singleSessionShiftId);
    });

    it('1.2 should reject duplicate check-in when active session already exists (409 Conflict)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/check-in')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({});

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/active attendance session already exists/i);
    });

    it('1.3 should reject direct concurrent database insert of a second active session via MySQL unique generated column', async () => {
      const active = await fixture.prisma.attendanceSession.findFirst({
        where: { userId: fixture.employeeId, status: AttendanceSessionStatus.ACTIVE },
      });
      expect(active).toBeDefined();

      // Attempt to insert another active session directly into Prisma
      await expect(
        fixture.prisma.attendanceSession.create({
          data: {
            attendanceRecordId: active!.attendanceRecordId,
            userId: fixture.employeeId,
            rawCheckInAt: new Date(),
            checkInAt: new Date(),
            status: AttendanceSessionStatus.ACTIVE,
          },
        }),
      ).rejects.toThrow();
    });

    it('1.4 should check out successfully and calculate session duration and record totals (200 OK)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/check-out')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({ remarks: 'Finished first shift' });

      expect(res.status).toBe(200);
      expect(res.body.data.session).toBeDefined();
      expect(res.body.data.session.status).toBe(AttendanceSessionStatus.COMPLETED);
      expect(res.body.data.session.checkOutAt).toBeDefined();
      expect(typeof res.body.data.session.durationSeconds).toBe('number');
      expect(res.body.data.record).toBeDefined();
      await fixture.prisma.attendanceCorrectionRequest.create({
        data: {
          attendanceRecordId: res.body.data.record.id,
          attendanceSessionId: res.body.data.session.id,
          userId: fixture.employeeId,
          reason: 'Correction child retained until isolated fixture cleanup',
        },
      });
    });

    it('1.5 should reject check-out when no active session exists (400 Bad Request)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/check-out')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/no active attendance session found/i);
    });

    it('1.6 should reject second check-in when shift has allowMultipleSessions: false (409 Conflict)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/check-in')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({});

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/multiple attendance sessions are not permitted/i);
    });
  });
}
