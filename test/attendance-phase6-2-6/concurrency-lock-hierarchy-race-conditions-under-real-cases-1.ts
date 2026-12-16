import request from 'supertest';
import { AttendanceCorrectionStatus, AttendanceSessionStatus, AttendanceStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';
import { CorrectionType } from '../../src/modules/attendance/dto/create-correction-request.dto';

import type { Fixture } from './fixture';

export function registerConcurrencyLockHierarchyRaceConditionsUnderRealCases1(fixture: Fixture) {
  it('3.1 should handle concurrent double-approval cleanly without deadlock (exactly one succeeds)', async () => {
    const rec = await fixture.prisma.attendanceRecord.create({
      data: {
        userId: fixture.employeeId,
        shiftDefinitionId: fixture.testShiftId,
        attendanceDate: parseDateOnly('2026-08-05'),
        shiftStartTimeSnapshot: new Date('2026-08-05T03:30:00.000Z'),
        shiftEndTimeSnapshot: new Date('2026-08-05T12:30:00.000Z'),
        fullDayThresholdSecondsSnapshot: 28800,
        halfDayThresholdSecondsSnapshot: 14400,
        overtimeThresholdSecondsSnapshot: 32400,
        allowMultipleSessionsSnapshot: true,
        breakPolicySnapshot: JSON.stringify({ paidAllowanceMinutes: 60, autoCloseGraceMinutes: 30, breakTypes: [] }),
        status: AttendanceStatus.PENDING_RECONCILIATION,
      },
    });
    fixture.createdRecordIds.push(rec.id);

    const sess = await fixture.prisma.attendanceSession.create({
      data: {
        attendanceRecordId: rec.id,
        userId: fixture.employeeId,
        rawCheckInAt: new Date('2026-08-05T03:30:00.000Z'),
        checkInAt: new Date('2026-08-05T03:30:00.000Z'),
        rawCheckOutAt: new Date('2026-08-05T10:00:00.000Z'),
        checkOutAt: new Date('2026-08-05T10:00:00.000Z'),
        durationSeconds: 23400,
        status: AttendanceSessionStatus.COMPLETED,
      },
    });

    const corrReq = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-08-05',
        attendanceSessionId: sess.id,
        correctionType: CorrectionType.INCORRECT_CHECK_OUT,
        requestedCheckOutAt: '2026-08-05T12:30:00.000Z',
        reason: 'Race test double approval',
      })
      .expect(201);

    const corrId = corrReq.body.data.id;
    fixture.createdCorrectionIds.push(corrId);

    // Concurrently fire two approvals (Super Admin and Manager)
    const [res1, res2] = await Promise.all([
      request(fixture.app.getHttpServer())
        .post(`/api/attendance/corrections/${corrId}/approve`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ managerNotes: 'Admin approve race' }),
      request(fixture.app.getHttpServer())
        .post(`/api/attendance/corrections/${corrId}/approve`)
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .send({ managerNotes: 'Manager approve race' }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 400]);

    const finalState = await fixture.prisma.attendanceCorrectionRequest.findUniqueOrThrow({
      where: { id: corrId },
    });
    expect(finalState.status).toBe(AttendanceCorrectionStatus.APPROVED);
  });

  it('3.2 should handle concurrent approval versus rejection cleanly (exactly one succeeds)', async () => {
    const rec = await fixture.prisma.attendanceRecord.create({
      data: {
        userId: fixture.employeeId,
        shiftDefinitionId: fixture.testShiftId,
        attendanceDate: parseDateOnly('2026-08-06'),
        shiftStartTimeSnapshot: new Date('2026-08-06T03:30:00.000Z'),
        shiftEndTimeSnapshot: new Date('2026-08-06T12:30:00.000Z'),
        fullDayThresholdSecondsSnapshot: 28800,
        halfDayThresholdSecondsSnapshot: 14400,
        overtimeThresholdSecondsSnapshot: 32400,
        allowMultipleSessionsSnapshot: true,
        breakPolicySnapshot: JSON.stringify({ paidAllowanceMinutes: 60, autoCloseGraceMinutes: 30, breakTypes: [] }),
        status: AttendanceStatus.PENDING_RECONCILIATION,
      },
    });
    fixture.createdRecordIds.push(rec.id);

    const corrReq = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-08-06',
        correctionType: CorrectionType.MISSED_CHECK_IN,
        requestedCheckInAt: '2026-08-06T03:30:00.000Z',
        requestedCheckOutAt: '2026-08-06T12:30:00.000Z',
        reason: 'Race test approve vs reject',
      })
      .expect(201);

    const corrId = corrReq.body.data.id;
    fixture.createdCorrectionIds.push(corrId);

    // Concurrently fire approve and reject
    const [resApprove, resReject] = await Promise.all([
      request(fixture.app.getHttpServer())
        .post(`/api/attendance/corrections/${corrId}/approve`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ managerNotes: 'Approve concurrent' }),
      request(fixture.app.getHttpServer())
        .post(`/api/attendance/corrections/${corrId}/reject`)
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .send({ managerNotes: 'Reject concurrent' }),
    ]);

    const statuses = [resApprove.status, resReject.status].sort();
    expect(statuses).toEqual([200, 400]);

    const finalState = await fixture.prisma.attendanceCorrectionRequest.findUniqueOrThrow({
      where: { id: corrId },
    });
    expect([AttendanceCorrectionStatus.APPROVED, AttendanceCorrectionStatus.REJECTED]).toContain(finalState.status);
  });

  it('3.3 should handle concurrent correction approval and recalculation without deadlock', async () => {
    const rec = await fixture.prisma.attendanceRecord.create({
      data: {
        userId: fixture.employeeId,
        shiftDefinitionId: fixture.testShiftId,
        attendanceDate: parseDateOnly('2026-08-07'),
        shiftStartTimeSnapshot: new Date('2026-08-07T03:30:00.000Z'),
        shiftEndTimeSnapshot: new Date('2026-08-07T12:30:00.000Z'),
        fullDayThresholdSecondsSnapshot: 28800,
        halfDayThresholdSecondsSnapshot: 14400,
        overtimeThresholdSecondsSnapshot: 32400,
        allowMultipleSessionsSnapshot: true,
        breakPolicySnapshot: JSON.stringify({ paidAllowanceMinutes: 60, autoCloseGraceMinutes: 30, breakTypes: [] }),
        status: AttendanceStatus.PENDING_RECONCILIATION,
      },
    });
    fixture.createdRecordIds.push(rec.id);

    const sess = await fixture.prisma.attendanceSession.create({
      data: {
        attendanceRecordId: rec.id,
        userId: fixture.employeeId,
        rawCheckInAt: new Date('2026-08-07T03:30:00.000Z'),
        checkInAt: new Date('2026-08-07T03:30:00.000Z'),
        rawCheckOutAt: new Date('2026-08-07T11:00:00.000Z'),
        checkOutAt: new Date('2026-08-07T11:00:00.000Z'),
        durationSeconds: 27000,
        status: AttendanceSessionStatus.COMPLETED,
      },
    });

    const corrReq = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-08-07',
        attendanceSessionId: sess.id,
        correctionType: CorrectionType.INCORRECT_CHECK_OUT,
        requestedCheckOutAt: '2026-08-07T12:30:00.000Z',
        reason: 'Race test approval vs recalculation',
      })
      .expect(201);

    const corrId = corrReq.body.data.id;
    fixture.createdCorrectionIds.push(corrId);

    // Concurrently run approval and recalculation
    const [approveRes, recalcRes] = await Promise.all([
      request(fixture.app.getHttpServer())
        .post(`/api/attendance/corrections/${corrId}/approve`)
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .send({ managerNotes: 'Approve with concurrent recalculation' }),
      request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${rec.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ isReconciled: true }),
    ]);

    expect(approveRes.status).toBe(200);
    expect(recalcRes.status).toBe(200);

    const finalRecord = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
      where: { id: rec.id },
    });
    expect(finalRecord.grossWorkingDurationSeconds).toBe(32400); // 9h
  });
}
