import request from 'supertest';
import { AttendanceStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerBreakAllocationCompleteContainmentEngineCases1(fixture: Fixture) {
  it('2.1 should allocate paid break allowance chronologically (Break 1: 1800s paid, Break 2: 1200s paid)', async () => {
    const record = await fixture.createTestRecord({ dateStr: '2026-04-05', paidAllowanceMinutes: 60 });
    await fixture.createSession({
      recordId: record.id,
      checkIn: '2026-04-05T09:00:00.000Z',
      checkOut: '2026-04-05T18:00:00.000Z', // 9h = 32400s
    });
    const b1 = await fixture.createBreak({
      recordId: record.id,
      start: '2026-04-05T10:00:00.000Z',
      end: '2026-04-05T10:30:00.000Z', // 30m = 1800s
    });
    const b2 = await fixture.createBreak({
      recordId: record.id,
      start: '2026-04-05T13:00:00.000Z',
      end: '2026-04-05T13:20:00.000Z', // 20m = 1200s
    });

    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/records/${record.id}/recalculate`)
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({})
      .expect(200);

    expect(res.body.data.result.paidBreakDurationSeconds).toBe(3000);
    expect(res.body.data.result.unpaidBreakDurationSeconds).toBe(0);
    expect(res.body.data.result.netWorkingDurationSeconds).toBe(32400);

    const dbB1 = await fixture.prisma.attendanceBreak.findUnique({ where: { id: b1.id } });
    const dbB2 = await fixture.prisma.attendanceBreak.findUnique({ where: { id: b2.id } });
    expect(dbB1?.paidDurationSeconds).toBe(1800);
    expect(dbB1?.unpaidDurationSeconds).toBe(0);
    expect(dbB2?.paidDurationSeconds).toBe(1200);
    expect(dbB2?.unpaidDurationSeconds).toBe(0);
  });

  it('2.2 should share daily paid allowance across multiple sessions on the same day', async () => {
    // 60 minutes = 3600s total daily allowance
    const record = await fixture.createTestRecord({ dateStr: '2026-04-06', paidAllowanceMinutes: 60 });
    // Session 1: 09:00 to 13:00 with 45m break (2700s)
    await fixture.createSession({
      recordId: record.id,
      checkIn: '2026-04-06T09:00:00.000Z',
      checkOut: '2026-04-06T13:00:00.000Z',
    });
    await fixture.createBreak({
      recordId: record.id,
      start: '2026-04-06T10:30:00.000Z',
      end: '2026-04-06T11:15:00.000Z', // 45m = 2700s
    });

    // Session 2: 14:00 to 18:00 with 30m break (1800s) -> remaining allowance is 900s
    await fixture.createSession({
      recordId: record.id,
      checkIn: '2026-04-06T14:00:00.000Z',
      checkOut: '2026-04-06T18:00:00.000Z',
    });
    const b2 = await fixture.createBreak({
      recordId: record.id,
      start: '2026-04-06T15:30:00.000Z',
      end: '2026-04-06T16:00:00.000Z', // 30m = 1800s
    });

    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/records/${record.id}/recalculate`)
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({})
      .expect(200);

    // Total paid break must equal 3600s (2700s from B1 + 900s from B2)
    expect(res.body.data.result.paidBreakDurationSeconds).toBe(3600);
    // Unpaid break is remaining 900s of B2
    expect(res.body.data.result.unpaidBreakDurationSeconds).toBe(900);

    const dbB2 = await fixture.prisma.attendanceBreak.findUnique({ where: { id: b2.id } });
    expect(dbB2?.paidDurationSeconds).toBe(900);
    expect(dbB2?.unpaidDurationSeconds).toBe(900);
  });

  it('2.3 should mark excess break duration beyond paid allowance as unpaid (5400s total: 3600s paid, 1800s unpaid)', async () => {
    const record = await fixture.createTestRecord({ dateStr: '2026-04-07', paidAllowanceMinutes: 60 });
    await fixture.createSession({
      recordId: record.id,
      checkIn: '2026-04-07T09:00:00.000Z',
      checkOut: '2026-04-07T18:00:00.000Z',
    });
    await fixture.createBreak({
      recordId: record.id,
      start: '2026-04-07T12:00:00.000Z',
      end: '2026-04-07T13:30:00.000Z', // 90 mins = 5400s
    });

    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/records/${record.id}/recalculate`)
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({})
      .expect(200);

    expect(res.body.data.result.paidBreakDurationSeconds).toBe(3600);
    expect(res.body.data.result.unpaidBreakDurationSeconds).toBe(1800);
  });

  it('2.4 should aggregate multiple unpaid breaks accurately', async () => {
    const record = await fixture.createTestRecord({ dateStr: '2026-04-08', paidAllowanceMinutes: 0 }); // 0 allowance
    await fixture.createSession({
      recordId: record.id,
      checkIn: '2026-04-08T09:00:00.000Z',
      checkOut: '2026-04-08T18:00:00.000Z',
    });
    await fixture.createBreak({
      recordId: record.id,
      start: '2026-04-08T11:00:00.000Z',
      end: '2026-04-08T11:10:00.000Z', // 600s
    });
    await fixture.createBreak({
      recordId: record.id,
      start: '2026-04-08T15:00:00.000Z',
      end: '2026-04-08T15:20:00.000Z', // 1200s
    });

    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/records/${record.id}/recalculate`)
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({})
      .expect(200);

    expect(res.body.data.result.paidBreakDurationSeconds).toBe(0);
    expect(res.body.data.result.unpaidBreakDurationSeconds).toBe(1800);
  });

  it('2.5 should flag a break occurring entirely outside a session, quarantine it, and credit 0 paid/unpaid', async () => {
    const record = await fixture.createTestRecord({ dateStr: '2026-04-09' });
    // Session: 09:00 to 13:00
    await fixture.createSession({
      recordId: record.id,
      checkIn: '2026-04-09T09:00:00.000Z',
      checkOut: '2026-04-09T13:00:00.000Z',
    });
    // Break occurs at 14:00 to 14:30 (completely outside session)
    const b = await fixture.createBreak({
      recordId: record.id,
      start: '2026-04-09T14:00:00.000Z',
      end: '2026-04-09T14:30:00.000Z',
    });

    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/records/${record.id}/recalculate`)
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({})
      .expect(200);

    expect(res.body.data.result.hasIntegrityAnomaly).toBe(true);
    expect(res.body.data.result.anomalyType).toBe('BREAK_OUTSIDE_SESSION');
    expect(res.body.data.result.status).toBe(AttendanceStatus.PENDING_RECONCILIATION);
    // Quarantined: not counted as paid or unpaid
    expect(res.body.data.result.paidBreakDurationSeconds).toBe(0);
    expect(res.body.data.result.unpaidBreakDurationSeconds).toBe(0);

    const dbBreak = await fixture.prisma.attendanceBreak.findUnique({ where: { id: b.id } });
    expect(dbBreak?.paidDurationSeconds).toBe(0);
    expect(dbBreak?.unpaidDurationSeconds).toBe(0);
  });

  it('2.6 should flag a break that starts inside but ends after checkout, quarantine it, and credit 0 paid/unpaid', async () => {
    const record = await fixture.createTestRecord({ dateStr: '2026-04-25' });
    // Session: 09:00 to 17:00
    await fixture.createSession({
      recordId: record.id,
      checkIn: '2026-04-25T09:00:00.000Z',
      checkOut: '2026-04-25T17:00:00.000Z',
    });
    // Break starts at 16:30 and ends at 17:30 (30m after checkout)
    const b = await fixture.createBreak({
      recordId: record.id,
      start: '2026-04-25T16:30:00.000Z',
      end: '2026-04-25T17:30:00.000Z',
    });

    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/records/${record.id}/recalculate`)
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({})
      .expect(200);

    expect(res.body.data.result.hasIntegrityAnomaly).toBe(true);
    expect(res.body.data.result.anomalyType).toBe('BREAK_NOT_CONTAINED_IN_SESSION');
    expect(res.body.data.result.status).toBe(AttendanceStatus.PENDING_RECONCILIATION);
    expect(res.body.data.result.paidBreakDurationSeconds).toBe(0);
    expect(res.body.data.result.unpaidBreakDurationSeconds).toBe(0);

    const dbBreak = await fixture.prisma.attendanceBreak.findUnique({ where: { id: b.id } });
    expect(dbBreak?.paidDurationSeconds).toBe(0);
    expect(dbBreak?.unpaidDurationSeconds).toBe(0);
  });

  it('2.7 should flag a break that starts before check-in but ends inside, quarantine it, and credit 0 paid/unpaid', async () => {
    const record = await fixture.createTestRecord({ dateStr: '2026-04-26' });
    // Session: 09:00 to 17:00
    await fixture.createSession({
      recordId: record.id,
      checkIn: '2026-04-26T09:00:00.000Z',
      checkOut: '2026-04-26T17:00:00.000Z',
    });
    // Break starts at 08:30 and ends at 09:30 (starts before check-in)
    const b = await fixture.createBreak({
      recordId: record.id,
      start: '2026-04-26T08:30:00.000Z',
      end: '2026-04-26T09:30:00.000Z',
    });

    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/records/${record.id}/recalculate`)
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({})
      .expect(200);

    expect(res.body.data.result.hasIntegrityAnomaly).toBe(true);
    expect(res.body.data.result.anomalyType).toBe('BREAK_NOT_CONTAINED_IN_SESSION');
    expect(res.body.data.result.status).toBe(AttendanceStatus.PENDING_RECONCILIATION);
    expect(res.body.data.result.paidBreakDurationSeconds).toBe(0);
    expect(res.body.data.result.unpaidBreakDurationSeconds).toBe(0);

    const dbBreak = await fixture.prisma.attendanceBreak.findUnique({ where: { id: b.id } });
    expect(dbBreak?.paidDurationSeconds).toBe(0);
    expect(dbBreak?.unpaidDurationSeconds).toBe(0);
  });
}
