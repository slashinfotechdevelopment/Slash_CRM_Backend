import request from 'supertest';
import { AttendanceStatus } from '../../src/generated/prisma/enums';
import { getAsiaKolkataDateString } from '../../src/modules/attendance/utils/attendance-calendar.util';

import type { Fixture } from './fixture';

export function registerAttendanceStatusReconciliationSnapshots(fixture: Fixture) {
  describe('4. Attendance Status, Reconciliation & Snapshots', () => {
    it('4.1 should evaluate status as PRESENT when net working duration meets or exceeds full-day threshold (28,800s)', async () => {
      const record = await fixture.createTestRecord({
        dateStr: '2026-04-18',
        halfDaySeconds: 14400,
        fullDaySeconds: 28800,
      });
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-18T09:00:00.000Z',
        checkOut: '2026-04-18T17:00:00.000Z', // 8 hours = 28,800s
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({})
        .expect(200);

      expect(res.body.data.result.status).toBe(AttendanceStatus.PRESENT);
    });

    it('4.2 should evaluate status as HALF_DAY when net duration meets half-day threshold but is below full-day threshold (18,000s)', async () => {
      const record = await fixture.createTestRecord({
        dateStr: '2026-04-19',
        halfDaySeconds: 14400,
        fullDaySeconds: 28800,
      });
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-19T09:00:00.000Z',
        checkOut: '2026-04-19T14:00:00.000Z', // 5 hours = 18,000s
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({})
        .expect(200);

      expect(res.body.data.result.status).toBe(AttendanceStatus.HALF_DAY);
    });

    it('4.3 should enforce absence cutoff on past shift: remain PENDING_RECONCILIATION before cutoff, transition to ABSENT on isReconciled: true', async () => {
      const record = await fixture.createTestRecord({
        dateStr: '2026-04-20',
        halfDaySeconds: 14400,
        fullDaySeconds: 28800,
      });
      // Only 2 hours worked (7,200s < 14,400s)
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-20T09:00:00.000Z',
        checkOut: '2026-04-20T11:00:00.000Z',
      });

      // Before EOD reconciliation cutoff:
      const pendingRes = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ isReconciled: false })
        .expect(200);

      expect(pendingRes.body.data.result.status).toBe(AttendanceStatus.PENDING_RECONCILIATION);

      // Past date has already passed cutoff: Super Admin finalizing is authorized
      const absentRes = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ isReconciled: true })
        .expect(200);

      expect(absentRes.body.data.result.status).toBe(AttendanceStatus.ABSENT);
    });

    it('4.4 should reject premature reconciliation on ongoing shift before server-side cutoff time (400 Bad Request)', async () => {
      const todayStr = getAsiaKolkataDateString(new Date());
      // Shift ends far in future today (23:59)
      const record = await fixture.createTestRecord({
        dateStr: todayStr,
        shiftStartTime: '09:00:00',
        shiftEndTime: '23:59:00',
        halfDaySeconds: 14400,
        fullDaySeconds: 28800,
      });
      await fixture.createSession({
        recordId: record.id,
        checkIn: `${todayStr}T09:00:00.000Z`,
        checkOut: `${todayStr}T11:00:00.000Z`,
      });

      // Client attempting to force isReconciled: true before shift cutoff must be rejected
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ isReconciled: true })
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Reconciliation cutoff has not elapsed for this shift');
    });

    it('4.5 should preserve historical snapshot authoritativeness even after parent ShiftDefinition is modified', async () => {
      // Record created with snapshot allowance = 60 mins (3600s)
      const record = await fixture.createTestRecord({ dateStr: '2026-04-21', paidAllowanceMinutes: 60 });
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-21T09:00:00.000Z',
        checkOut: '2026-04-21T18:00:00.000Z',
      });
      await fixture.createBreak({
        recordId: record.id,
        start: '2026-04-21T12:00:00.000Z',
        end: '2026-04-21T13:00:00.000Z', // 60 mins = 3600s
      });

      // Mutate parent ShiftDefinition in the database to 15 mins allowance
      await fixture.prisma.shiftDefinition.update({
        where: { id: fixture.testShiftId },
        data: {
          breakPolicySnapshot: JSON.stringify({
            paidAllowanceMinutes: 15,
            breakTypes: fixture.defaultBreakPolicy.breakTypes,
          }),
        },
      });

      // Recalculate existing record: must still read immutable snapshot (60 mins), NOT mutated shift definition (15 mins)
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({})
        .expect(200);

      expect(res.body.data.result.paidBreakDurationSeconds).toBe(3600);
      expect(res.body.data.result.unpaidBreakDurationSeconds).toBe(0);
    });

    it('4.6 should reject reconciliation finalization by ordinary shift manager lacking attendance.resolve_incident (403 Forbidden)', async () => {
      const record = await fixture.createTestRecord({ dateStr: '2026-04-29' });
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-29T09:00:00.000Z',
        checkOut: '2026-04-29T11:00:00.000Z',
      });

      // PM has attendance.manage_shifts but lacks attendance.resolve_incident
      // Calling recalculate without isReconciled: true is allowed:
      const okRes = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .send({})
        .expect(200);
      expect(okRes.body.success).toBe(true);

      // Attempting to finalize reconciliation with isReconciled: true must be rejected:
      const forbiddenRes = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .send({ isReconciled: true });

      expect(forbiddenRes.status).toBe(403);

      expect(forbiddenRes.body.success).toBe(false);
      expect(forbiddenRes.body.message).toBe('The relevant permission is required.');
    });

    it('requires the finalization permission for a shift manager?s own attendance record', async () => {
      const record = await fixture.createTestRecord({ dateStr: '2026-04-29', userId: fixture.managerId });
      await fixture.createSession({
        recordId: record.id, userId: fixture.managerId,
        checkIn: '2026-04-29T09:00:00.000Z', checkOut: '2026-04-29T11:00:00.000Z',
      });

      const recalculate = (isReconciled: boolean) => request(fixture.app.getHttpServer())
        .post('/api/attendance/records/' + record.id + '/recalculate')
        .set('Authorization', 'Bearer ' + fixture.managerToken)
        .send({ isReconciled });
      await recalculate(false).expect(200);
      const denied = await recalculate(true).expect(403);
      expect(denied.body).toMatchObject({ success: false, message: 'The relevant permission is required.' });
      const stored = await fixture.prisma.attendanceRecord.findUniqueOrThrow({ where: { id: record.id } });
      expect(stored.reconciledAt).toBeNull();
    });
  });
}
