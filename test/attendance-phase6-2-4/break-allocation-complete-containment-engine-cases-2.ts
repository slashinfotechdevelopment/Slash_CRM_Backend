import request from 'supertest';
import { AttendanceStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerBreakAllocationCompleteContainmentEngineCases2(fixture: Fixture) {
  it('2.8 should flag a break that spans across two distinct sessions, quarantine it, and credit 0 paid/unpaid', async () => {
    const record = await fixture.createTestRecord({ dateStr: '2026-04-27' });
    // Session 1: 09:00 to 12:00
    await fixture.createSession({
      recordId: record.id,
      checkIn: '2026-04-27T09:00:00.000Z',
      checkOut: '2026-04-27T12:00:00.000Z',
    });
    // Session 2: 13:00 to 18:00
    await fixture.createSession({
      recordId: record.id,
      checkIn: '2026-04-27T13:00:00.000Z',
      checkOut: '2026-04-27T18:00:00.000Z',
    });
    // Break spans across both sessions: 11:30 to 13:30
    const b = await fixture.createBreak({
      recordId: record.id,
      start: '2026-04-27T11:30:00.000Z',
      end: '2026-04-27T13:30:00.000Z',
    });

    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/records/${record.id}/recalculate`)
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({})
      .expect(200);

    expect(res.body.data.result.hasIntegrityAnomaly).toBe(true);
    expect(res.body.data.result.anomalyType).toBe('BREAK_OVERLAPS_MULTIPLE_SESSIONS');
    expect(res.body.data.result.status).toBe(AttendanceStatus.PENDING_RECONCILIATION);
    expect(res.body.data.result.paidBreakDurationSeconds).toBe(0);
    expect(res.body.data.result.unpaidBreakDurationSeconds).toBe(0);

    const dbBreak = await fixture.prisma.attendanceBreak.findUnique({ where: { id: b.id } });
    expect(dbBreak?.paidDurationSeconds).toBe(0);
    expect(dbBreak?.unpaidDurationSeconds).toBe(0);
  });

  it('2.9 should flag mutually overlapping breaks, quarantine them, and credit 0 paid/unpaid', async () => {
    const record = await fixture.createTestRecord({ dateStr: '2026-04-28' });
    // Session: 09:00 to 18:00
    await fixture.createSession({
      recordId: record.id,
      checkIn: '2026-04-28T09:00:00.000Z',
      checkOut: '2026-04-28T18:00:00.000Z',
    });
    // Break 1: 10:00 to 10:30
    const b1 = await fixture.createBreak({
      recordId: record.id,
      start: '2026-04-28T10:00:00.000Z',
      end: '2026-04-28T10:30:00.000Z',
    });
    // Break 2: 10:15 to 10:45 (overlapping by 15 mins)
    const b2 = await fixture.createBreak({
      recordId: record.id,
      start: '2026-04-28T10:15:00.000Z',
      end: '2026-04-28T10:45:00.000Z',
    });

    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/records/${record.id}/recalculate`)
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({})
      .expect(200);

    expect(res.body.data.result.hasIntegrityAnomaly).toBe(true);
    expect(res.body.data.result.anomalyType).toBe('OVERLAPPING_BREAKS');
    expect(res.body.data.result.status).toBe(AttendanceStatus.PENDING_RECONCILIATION);
    expect(res.body.data.result.paidBreakDurationSeconds).toBe(0);
    expect(res.body.data.result.unpaidBreakDurationSeconds).toBe(0);

    const dbB1 = await fixture.prisma.attendanceBreak.findUnique({ where: { id: b1.id } });
    const dbB2 = await fixture.prisma.attendanceBreak.findUnique({ where: { id: b2.id } });
    expect(dbB1?.paidDurationSeconds).toBe(0);
    expect(dbB2?.paidDurationSeconds).toBe(0);
  });

  it('2.10 should flag an incomplete break (endedAt == null) as an unresolved anomaly and hold status in PENDING_RECONCILIATION', async () => {
    const record = await fixture.createTestRecord({ dateStr: '2026-04-10' });
    await fixture.createSession({
      recordId: record.id,
      checkIn: '2026-04-10T09:00:00.000Z',
      checkOut: '2026-04-10T18:00:00.000Z',
    });
    const activeBreak = await fixture.createBreak({
      recordId: record.id,
      start: '2026-04-10T12:00:00.000Z',
      end: null, // active/unresolved
    });

    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/records/${record.id}/recalculate`)
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({ isReconciled: true })
      .expect(200);

    expect(res.body.data.result.hasIntegrityAnomaly).toBe(true);
    expect(res.body.data.result.anomalyType).toBe('ACTIVE_BREAK_UNRESOLVED');
    expect(res.body.data.result.status).toBe(AttendanceStatus.PENDING_RECONCILIATION);

    // Clean up active break
    await fixture.prisma.attendanceBreak.delete({ where: { id: activeBreak.id } });
  });

  it('2.11 should compute correct net working duration (Gross 28,800s - Unpaid 1,800s = Net 27,000s)', async () => {
    const record = await fixture.createTestRecord({ dateStr: '2026-04-11', paidAllowanceMinutes: 0 }); // 0 allowance -> all unpaid
    await fixture.createSession({
      recordId: record.id,
      checkIn: '2026-04-11T09:00:00.000Z',
      checkOut: '2026-04-11T17:00:00.000Z', // 8h = 28,800s
    });
    await fixture.createBreak({
      recordId: record.id,
      start: '2026-04-11T13:00:00.000Z',
      end: '2026-04-11T13:30:00.000Z', // 30m = 1800s
    });

    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/records/${record.id}/recalculate`)
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({})
      .expect(200);

    expect(res.body.data.result.grossWorkingDurationSeconds).toBe(28800);
    expect(res.body.data.result.unpaidBreakDurationSeconds).toBe(1800);
    expect(res.body.data.result.netWorkingDurationSeconds).toBe(27000);
  });
}
