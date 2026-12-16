import request from 'supertest';
import { AttendanceSessionStatus, AttendanceStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';
import { CorrectionType } from '../../src/modules/attendance/dto/create-correction-request.dto';

import type { Fixture } from './fixture';

export function registerConcurrencyLockHierarchyRaceConditionsUnderRealCases2(fixture: Fixture) {
  it('3.4 should serialize concurrent duplicate correction request creation on the same record (exactly one succeeds, one rejected with 409 Conflict)', async () => {
    const dateStr = '2026-08-08';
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
        rawCheckInAt: new Date('2026-08-08T03:30:00.000Z'),
        checkInAt: new Date('2026-08-08T03:30:00.000Z'),
        rawCheckOutAt: new Date('2026-08-08T12:30:00.000Z'),
        checkOutAt: new Date('2026-08-08T12:30:00.000Z'),
        durationSeconds: 32400,
        status: AttendanceSessionStatus.COMPLETED,
      },
    });

    // Submit 2 identical correction requests at the exact same time
    const [reqA, reqB] = await Promise.all([
      request(fixture.app.getHttpServer())
        .post('/api/attendance/corrections')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({
          attendanceDate: dateStr,
          attendanceSessionId: sess.id,
          correctionType: CorrectionType.INCORRECT_CHECK_OUT,
          requestedCheckOutAt: '2026-08-08T13:00:00.000Z',
          reason: 'Race test creation duplicate A',
        }),
      request(fixture.app.getHttpServer())
        .post('/api/attendance/corrections')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({
          attendanceDate: dateStr,
          attendanceSessionId: sess.id,
          correctionType: CorrectionType.INCORRECT_CHECK_OUT,
          requestedCheckOutAt: '2026-08-08T13:00:00.000Z',
          reason: 'Race test creation duplicate B',
        }),
    ]);

    const statuses = [reqA.status, reqB.status].sort();
    expect(statuses).toEqual([201, 409]);

    const successful = reqA.status === 201 ? reqA.body.data : reqB.body.data;
    fixture.createdCorrectionIds.push(successful.id);
  });

  it('3.5 should handle concurrent correction approval and checkout without deadlock', async () => {
    const dateStr = '2026-08-09';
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

    // Session 1: completed
    const sess1 = await fixture.prisma.attendanceSession.create({
      data: {
        attendanceRecordId: rec.id,
        userId: fixture.employeeId,
        rawCheckInAt: new Date('2026-08-09T03:30:00.000Z'),
        checkInAt: new Date('2026-08-09T03:30:00.000Z'),
        rawCheckOutAt: new Date('2026-08-09T07:30:00.000Z'),
        checkOutAt: new Date('2026-08-09T07:30:00.000Z'),
        durationSeconds: 14400,
        status: AttendanceSessionStatus.COMPLETED,
      },
    });

    // Session 2: active session currently running
    await fixture.prisma.attendanceSession.create({
      data: {
        attendanceRecordId: rec.id,
        userId: fixture.employeeId,
        rawCheckInAt: new Date('2026-08-09T08:00:00.000Z'),
        checkInAt: new Date('2026-08-09T08:00:00.000Z'),
        status: AttendanceSessionStatus.ACTIVE,
      },
    });

    // Correction request for session 1
    const corr = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: dateStr,
        attendanceSessionId: sess1.id,
        correctionType: CorrectionType.INCORRECT_CHECK_OUT,
        requestedCheckOutAt: '2026-08-09T07:45:00.000Z',
        reason: 'Extend session 1 to 07:45',
      })
      .expect(201);
    fixture.createdCorrectionIds.push(corr.body.data.id);

    // Concurrently approve correction for session 1 while employee performs checkout on session 2
    const [approveRes, checkOutRes] = await Promise.all([
      request(fixture.app.getHttpServer())
        .post(`/api/attendance/corrections/${corr.body.data.id}/approve`)
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .send({ managerNotes: 'Approve session 1 concurrent with checkout' }),
      request(fixture.app.getHttpServer())
        .post('/api/attendance/check-out')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({}),
    ]);

    expect(approveRes.status).toBe(200);
    expect(checkOutRes.status).toBe(200);
  });

  it('3.6 should handle concurrent correction approval and overtime approval without deadlock', async () => {
    const dateStr = '2026-08-10';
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
        rawCheckInAt: new Date('2026-08-10T03:30:00.000Z'),
        checkInAt: new Date('2026-08-10T03:30:00.000Z'),
        rawCheckOutAt: new Date('2026-08-10T12:30:00.000Z'),
        checkOutAt: new Date('2026-08-10T12:30:00.000Z'),
        durationSeconds: 32400,
        status: AttendanceSessionStatus.COMPLETED,
      },
    });

    // Create correction request
    const corr = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: dateStr,
        attendanceSessionId: sess.id,
        correctionType: CorrectionType.INCORRECT_CHECK_OUT,
        requestedCheckOutAt: '2026-08-10T13:00:00.000Z',
        reason: 'Correct checkout to 13:00',
      })
      .expect(201);
    fixture.createdCorrectionIds.push(corr.body.data.id);

    // Create overtime request
    const ot = await fixture.prisma.attendanceOvertimeRequest.create({
      data: {
        userId: fixture.employeeId,
        attendanceDate: parsedDate,
        startTime: new Date('2026-08-10T13:00:00.000Z'),
        endTime: new Date('2026-08-10T15:00:00.000Z'),
        reason: 'Project release overtime',
        status: 'PENDING',
      },
    });

    // Concurrently approve correction and approve overtime
    const [corrApprove, otApprove] = await Promise.all([
      request(fixture.app.getHttpServer())
        .post(`/api/attendance/corrections/${corr.body.data.id}/approve`)
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .send({ managerNotes: 'Approve correction concurrent with OT' }),
      request(fixture.app.getHttpServer())
        .post(`/api/attendance/overtime/${ot.id}/approve`)
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .send({ approvedDurationMinutes: 120 }),
    ]);

    expect(corrApprove.status).toBe(200);
    expect(otApprove.status).toBe(200);

    // Clean up OT record
    await fixture.prisma.attendanceOvertimeRequest.delete({ where: { id: ot.id } });
  });
}
