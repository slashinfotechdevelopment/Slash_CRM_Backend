import request from 'supertest';
import { AttendanceSessionStatus, AttendanceStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerWorkingSessionsAggregationEngine(fixture: Fixture) {
  describe('1. Working Sessions & Aggregation Engine', () => {
    it('1.1 should accurately calculate duration for a single completed session (28,800s = 8 hours)', async () => {
      const record = await fixture.createTestRecord({ dateStr: '2026-04-01' });
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-01T09:00:00.000Z',
        checkOut: '2026-04-01T17:00:00.000Z',
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({})
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.result.grossWorkingDurationSeconds).toBe(28800);
      expect(res.body.data.result.netWorkingDurationSeconds).toBe(28800);
      expect(res.body.data.result.hasIntegrityAnomaly).toBe(false);

      const dbRecord = await fixture.prisma.attendanceRecord.findUnique({ where: { id: record.id } });
      expect(dbRecord?.grossWorkingDurationSeconds).toBe(28800);
    });

    it('1.2 should aggregate multiple disjoint completed sessions correctly across the day (14,400s + 14,400s = 28,800s)', async () => {
      const record = await fixture.createTestRecord({ dateStr: '2026-04-02' });
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-02T09:00:00.000Z',
        checkOut: '2026-04-02T13:00:00.000Z', // 4h = 14400s
      });
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-02T14:00:00.000Z',
        checkOut: '2026-04-02T18:00:00.000Z', // 4h = 14400s
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({})
        .expect(200);

      expect(res.body.data.result.grossWorkingDurationSeconds).toBe(28800);
      expect(res.body.data.result.netWorkingDurationSeconds).toBe(28800);
      expect(res.body.data.result.hasIntegrityAnomaly).toBe(false);
    });

    it('1.3 should detect overlapping sessions, flag integrity anomaly, and take geometric union without double counting', async () => {
      const record = await fixture.createTestRecord({ dateStr: '2026-04-03' });
      // Session 1: 09:00 to 13:00 (4 hours)
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-03T09:00:00.000Z',
        checkOut: '2026-04-03T13:00:00.000Z',
      });
      // Session 2: 12:00 to 15:00 (3 hours, overlapping by 1 hour)
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-03T12:00:00.000Z',
        checkOut: '2026-04-03T15:00:00.000Z',
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({})
        .expect(200);

      // Union of [09:00, 13:00] and [12:00, 15:00] is [09:00, 15:00] = 6 hours = 21,600s (NOT 7 hours)
      expect(res.body.data.result.grossWorkingDurationSeconds).toBe(21600);
      expect(res.body.data.result.hasIntegrityAnomaly).toBe(true);
      expect(res.body.data.result.anomalyType).toBe('OVERLAPPING_SESSIONS');
      expect(res.body.data.result.status).toBe(AttendanceStatus.PENDING_RECONCILIATION);

      const dbRecord = await fixture.prisma.attendanceRecord.findUnique({ where: { id: record.id } });
      expect(dbRecord?.hasIntegrityAnomaly).toBe(true);
      expect(dbRecord?.anomalyType).toBe('OVERLAPPING_SESSIONS');
    });

    it('1.4 should handle incomplete active sessions by not counting them as completed and holding status in PENDING_RECONCILIATION', async () => {
      const record = await fixture.createTestRecord({ dateStr: '2026-04-04' });
      // Completed session: 09:00 to 12:00 (3 hours = 10,800s)
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-04T09:00:00.000Z',
        checkOut: '2026-04-04T12:00:00.000Z',
      });
      // Active session: 13:00 to null
      const activeSession = await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-04T13:00:00.000Z',
        checkOut: null,
        status: AttendanceSessionStatus.ACTIVE,
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ isReconciled: true })
        .expect(200);

      // Only the completed session is counted in gross
      expect(res.body.data.result.grossWorkingDurationSeconds).toBe(10800);
      // Status must remain PENDING_RECONCILIATION despite isReconciled: true because an active session is unresolved
      expect(res.body.data.result.status).toBe(AttendanceStatus.PENDING_RECONCILIATION);

      // Clean up active session to release virtual lock
      await fixture.prisma.attendanceSession.delete({ where: { id: activeSession.id } });
    });
  });
}
