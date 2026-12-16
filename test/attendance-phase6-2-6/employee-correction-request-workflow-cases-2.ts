import request from 'supertest';
import { AttendanceSessionStatus, AttendanceStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';
import { CorrectionType } from '../../src/modules/attendance/dto/create-correction-request.dto';

import type { Fixture } from './fixture';

export function registerEmployeeCorrectionRequestWorkflowCases2(fixture: Fixture) {
  it('1.10 should forbid employee from cancelling another employee’s request (403 Forbidden)', async () => {
    const otherReq = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.otherEmployeeToken}`)
      .send({
        attendanceDate: '2026-07-17',
        correctionType: CorrectionType.OTHER,
        requestedCheckInAt: '2026-07-17T03:30:00.000Z',
        requestedCheckOutAt: '2026-07-17T12:30:00.000Z',
        reason: 'Other employee correction',
      })
      .expect(201);

    fixture.createdCorrectionIds.push(otherReq.body.data.id);
    fixture.createdRecordIds.push(otherReq.body.data.attendanceRecordId);

    // Main employee tries to cancel other employee's request
    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/corrections/${otherReq.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({})
      .expect(403);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('only cancel your own');
  });

  it('1.11 should forbid cancelling a non-pending request (400 Bad Request)', async () => {
    // createdCorrectionId was created in 1.1; cancel it first, then try cancelling again
    const dummyReq = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-07-18',
        correctionType: CorrectionType.OTHER,
        requestedCheckInAt: '2026-07-18T03:30:00.000Z',
        requestedCheckOutAt: '2026-07-18T12:30:00.000Z',
        reason: 'Dummy test for cancel',
      })
      .expect(201);

    fixture.createdCorrectionIds.push(dummyReq.body.data.id);
    fixture.createdRecordIds.push(dummyReq.body.data.attendanceRecordId);

    await request(fixture.app.getHttpServer())
      .post(`/api/attendance/corrections/${dummyReq.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({})
      .expect(200);

    // Second cancel should fail
    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/corrections/${dummyReq.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({})
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('no longer pending');
  });

  it('1.12 should submit a valid break correction request (201 Created)', async () => {
    // Create session and break for 2026-07-02
    const dateStr = '2026-07-02';
    const parsedDate = parseDateOnly(dateStr);
    const rec = await fixture.prisma.attendanceRecord.create({
      data: {
        userId: fixture.employeeId,
        shiftDefinitionId: fixture.testShiftId,
        attendanceDate: parsedDate,
        status: AttendanceStatus.PENDING_RECONCILIATION,
        ...fixture.createRecordSnapshotData(dateStr),
      },
    });
    fixture.createdRecordIds.push(rec.id);

    const sess = await fixture.prisma.attendanceSession.create({
      data: {
        attendanceRecordId: rec.id,
        userId: fixture.employeeId,
        rawCheckInAt: new Date('2026-07-02T03:30:00.000Z'),
        checkInAt: new Date('2026-07-02T03:30:00.000Z'),
        rawCheckOutAt: new Date('2026-07-02T12:30:00.000Z'),
        checkOutAt: new Date('2026-07-02T12:30:00.000Z'),
        durationSeconds: 32400,
        status: AttendanceSessionStatus.COMPLETED,
      },
    });

    const brk = await fixture.prisma.attendanceBreak.create({
      data: {
        attendanceRecordId: rec.id,
        userId: fixture.employeeId,
        breakTypeId: 'LUNCH',
        startedAt: new Date('2026-07-02T07:00:00.000Z'),
        endedAt: new Date('2026-07-02T07:45:00.000Z'),
        paidDurationSeconds: 2700,
        unpaidDurationSeconds: 0,
      },
    });

    const res = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: dateStr,
        attendanceSessionId: sess.id,
        attendanceBreakId: brk.id,
        correctionType: CorrectionType.INCORRECT_BREAK,
        requestedBreakStartedAt: '2026-07-02T07:15:00.000Z',
        requestedBreakEndedAt: '2026-07-02T07:45:00.000Z',
        reason: 'Started break 15 minutes later than recorded',
      })
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.data.evidenceMetadata.breakCorrection.attendanceBreakId).toBe(brk.id);
    fixture.createdCorrectionIds.push(res.body.data.id);
  });

  it('1.13 should reject break correction with invalid ownership (400 Bad Request)', async () => {
    const res = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-07-02',
        attendanceBreakId: 'non_existent_break_id',
        correctionType: CorrectionType.INCORRECT_BREAK,
        requestedBreakStartedAt: '2026-07-02T07:15:00.000Z',
        requestedBreakEndedAt: '2026-07-02T07:45:00.000Z',
        reason: 'Invalid break ownership test',
      })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('does not belong to this attendance record or user');
  });

  it('1.14 should reject break correction not contained within an attendance session (400 Bad Request)', async () => {
    const brk = await fixture.prisma.attendanceBreak.findFirstOrThrow({
      where: { userId: fixture.employeeId, attendanceRecord: { attendanceDate: parseDateOnly('2026-07-02') } },
    });

    // Attempt break before session checkIn (02:00 to 03:00)
    const res = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-07-02',
        attendanceBreakId: brk.id,
        correctionType: CorrectionType.INCORRECT_BREAK,
        requestedBreakStartedAt: '2026-07-02T02:00:00.000Z',
        requestedBreakEndedAt: '2026-07-02T03:00:00.000Z',
        reason: 'Break outside session hours',
      })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('must be fully contained within an attendance session');
  });

  it('1.15 should reject break correction overlapping with another existing break (400 Bad Request)', async () => {
    const rec = await fixture.prisma.attendanceRecord.findFirstOrThrow({
      where: { userId: fixture.employeeId, attendanceDate: parseDateOnly('2026-07-02') },
    });
    // Add a second break: 08:30 to 09:00
    const brk2 = await fixture.prisma.attendanceBreak.create({
      data: {
        attendanceRecordId: rec.id,
        userId: fixture.employeeId,
        breakTypeId: 'TEA',
        startedAt: new Date('2026-07-02T08:30:00.000Z'),
        endedAt: new Date('2026-07-02T09:00:00.000Z'),
      },
    });

    // Try correcting brk2 to 07:30 - 08:00 (overlaps with brk1 which is 07:00 - 07:45)
    const res = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-07-02',
        attendanceBreakId: brk2.id,
        correctionType: CorrectionType.INCORRECT_BREAK,
        requestedBreakStartedAt: '2026-07-02T07:30:00.000Z',
        requestedBreakEndedAt: '2026-07-02T08:00:00.000Z',
        reason: 'Overlapping break test',
      })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('overlaps with another existing break');
  });
}
