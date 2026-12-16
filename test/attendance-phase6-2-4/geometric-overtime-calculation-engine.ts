import request from 'supertest';

import type { Fixture } from './fixture';

export function registerGeometricOvertimeCalculationEngine(fixture: Fixture) {
  describe('3. Geometric Overtime Calculation Engine', () => {
    it('3.1 should credit 0 overtime when actual post-shift work occurs without approved overtime request', async () => {
      // Shift ends at 18:00
      const record = await fixture.createTestRecord({ dateStr: '2026-04-12', shiftEndTime: '18:00:00' });
      // Employee worked until 20:00 (2 hours post-shift)
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-12T09:00:00.000Z',
        checkOut: '2026-04-12T20:00:00.000Z',
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({})
        .expect(200);

      expect(res.body.data.result.verifiedOvertimeSeconds).toBe(0);
    });

    it('3.2 should credit 0 overtime when overtime is approved but employee performed 0 actual post-shift work', async () => {
      const record = await fixture.createTestRecord({ dateStr: '2026-04-13', shiftEndTime: '18:00:00' });
      // Approved overtime 18:00 to 20:00
      await fixture.createOvertime({
        dateStr: '2026-04-13',
        start: '2026-04-13T18:00:00.000Z',
        end: '2026-04-13T20:00:00.000Z',
      });
      // Employee left exactly at 18:00
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-13T09:00:00.000Z',
        checkOut: '2026-04-13T18:00:00.000Z',
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({})
        .expect(200);

      expect(res.body.data.result.verifiedOvertimeSeconds).toBe(0);
    });

    it('3.3 should calculate exact partial overlap between actual work and approved overtime window (4,500s)', async () => {
      const record = await fixture.createTestRecord({ dateStr: '2026-04-14', shiftEndTime: '18:00:00' });
      // Approved overtime window: 18:00 to 20:00 (2 hours = 7200s)
      await fixture.createOvertime({
        dateStr: '2026-04-14',
        start: '2026-04-14T18:00:00.000Z',
        end: '2026-04-14T20:00:00.000Z',
      });
      // Employee worked until 19:15 (1h 15m post-shift = 4500s)
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-14T09:00:00.000Z',
        checkOut: '2026-04-14T19:15:00.000Z',
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({})
        .expect(200);

      expect(res.body.data.result.verifiedOvertimeSeconds).toBe(4500);
    });

    it('3.4 should merge multiple overlapping overtime authorizations into a disjoint union without double-counting (9,000s = 2.5 hours)', async () => {
      const record = await fixture.createTestRecord({ dateStr: '2026-04-15', shiftEndTime: '18:00:00' });
      // Overtime 1: 18:00 to 19:30 (90 mins)
      await fixture.createOvertime({
        dateStr: '2026-04-15',
        start: '2026-04-15T18:00:00.000Z',
        end: '2026-04-15T19:30:00.000Z',
      });
      // Overtime 2: 19:00 to 20:30 (90 mins, overlapping by 30 mins)
      await fixture.createOvertime({
        dateStr: '2026-04-15',
        start: '2026-04-15T19:00:00.000Z',
        end: '2026-04-15T20:30:00.000Z',
      });
      // Actual work: 18:00 to 20:30 (150 mins = 9000s)
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-15T09:00:00.000Z',
        checkOut: '2026-04-15T20:30:00.000Z',
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({})
        .expect(200);

      // Union of [18:00, 19:30] and [19:00, 20:30] is [18:00, 20:30] = 150m = 9000s (NOT 10800s)
      expect(res.body.data.result.verifiedOvertimeSeconds).toBe(9000);
    });

    it('3.5 should subtract exact unpaid break intervals falling inside the authorized overtime window (7200s - 1800s = 5400s)', async () => {
      const record = await fixture.createTestRecord({ dateStr: '2026-04-16', shiftEndTime: '18:00:00', paidAllowanceMinutes: 0 }); // all unpaid
      // Approved overtime: 18:00 to 20:00 (2h = 7200s)
      await fixture.createOvertime({
        dateStr: '2026-04-16',
        start: '2026-04-16T18:00:00.000Z',
        end: '2026-04-16T20:00:00.000Z',
      });
      // Work: 09:00 to 20:00
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-16T09:00:00.000Z',
        checkOut: '2026-04-16T20:00:00.000Z',
      });
      // Unpaid break during overtime: 18:45 to 19:15 (30 mins = 1800s)
      await fixture.createBreak({
        recordId: record.id,
        start: '2026-04-16T18:45:00.000Z',
        end: '2026-04-16T19:15:00.000Z',
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({})
        .expect(200);

      expect(res.body.data.result.verifiedOvertimeSeconds).toBe(5400);
    });

    it('3.6 should not deduct paid breaks during regular shift hours from overtime credit', async () => {
      const record = await fixture.createTestRecord({ dateStr: '2026-04-17', shiftEndTime: '18:00:00', paidAllowanceMinutes: 60 });
      // Approved overtime: 18:00 to 20:00 (2h = 7200s)
      await fixture.createOvertime({
        dateStr: '2026-04-17',
        start: '2026-04-17T18:00:00.000Z',
        end: '2026-04-17T20:00:00.000Z',
      });
      // Work: 09:00 to 20:00
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-17T09:00:00.000Z',
        checkOut: '2026-04-17T20:00:00.000Z',
      });
      // Paid break during normal hours: 11:00 to 11:30 (30 mins)
      await fixture.createBreak({
        recordId: record.id,
        start: '2026-04-17T11:00:00.000Z',
        end: '2026-04-17T11:30:00.000Z',
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({})
        .expect(200);

      // Overtime must still be fully credited (7200s)
      expect(res.body.data.result.verifiedOvertimeSeconds).toBe(7200);
    });
  });
}
