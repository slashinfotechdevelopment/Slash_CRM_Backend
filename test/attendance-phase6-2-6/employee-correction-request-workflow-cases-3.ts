import request from 'supertest';
import { AttendanceSessionStatus, AttendanceStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';
import { CorrectionType } from '../../src/modules/attendance/dto/create-correction-request.dto';

import type { Fixture } from './fixture';

export function registerEmployeeCorrectionRequestWorkflowCases3(fixture: Fixture) {
  it('1.16 should correct missed check-in when checkout already exists (201 Created)', async () => {
    const dateStr = '2026-07-27';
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
        rawCheckInAt: new Date('2026-07-27T04:30:00.000Z'),
        checkInAt: new Date('2026-07-27T04:30:00.000Z'),
        rawCheckOutAt: new Date('2026-07-27T12:30:00.000Z'),
        checkOutAt: new Date('2026-07-27T12:30:00.000Z'),
        durationSeconds: 28800,
        status: AttendanceSessionStatus.COMPLETED,
      },
    });

    const res = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: dateStr,
        attendanceSessionId: sess.id,
        correctionType: CorrectionType.MISSED_CHECK_IN,
        requestedCheckInAt: '2026-07-27T03:30:00.000Z',
        reason: 'Card swipe missed at morning check-in',
      })
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.data.requestedCheckInAt).toBe('2026-07-27T03:30:00.000Z');
    expect(res.body.data.requestedCheckOutAt).toBeNull();
    fixture.createdCorrectionIds.push(res.body.data.id);
  });

  it('1.17 should correct missed check-out when check-in already exists (201 Created)', async () => {
    const dateStr = '2026-07-26';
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
        rawCheckInAt: new Date('2026-07-26T03:30:00.000Z'),
        checkInAt: new Date('2026-07-26T03:30:00.000Z'),
        rawCheckOutAt: null,
        checkOutAt: null,
        durationSeconds: null,
        status: AttendanceSessionStatus.ACTIVE,
      },
    });

    const res = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: dateStr,
        attendanceSessionId: sess.id,
        correctionType: CorrectionType.MISSED_CHECK_OUT,
        requestedCheckOutAt: '2026-07-26T12:30:00.000Z',
        reason: 'Forgot to swipe out at turnstile',
      })
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.data.requestedCheckOutAt).toBe('2026-07-26T12:30:00.000Z');
    fixture.createdCorrectionIds.push(res.body.data.id);

    // Close the session so it doesn't leave an active session for employee
    await fixture.prisma.attendanceSession.update({
      where: { id: sess.id },
      data: {
        status: AttendanceSessionStatus.COMPLETED,
        checkOutAt: new Date('2026-07-26T12:30:00.000Z'),
        rawCheckOutAt: new Date('2026-07-26T12:30:00.000Z'),
        durationSeconds: 32400,
      },
    });
  });

  it('1.18 should reject missing session correction when only one timestamp is supplied (400 Bad Request)', async () => {
    const res = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-07-24',
        correctionType: CorrectionType.MISSED_CHECK_IN,
        requestedCheckInAt: '2026-07-24T03:30:00.000Z',
        reason: 'Incomplete missing session',
      })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('Both requestedCheckInAt and requestedCheckOutAt are required');
  });
}
