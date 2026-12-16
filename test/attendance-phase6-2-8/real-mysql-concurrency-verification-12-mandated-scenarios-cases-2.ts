import request from 'supertest';
import { AttendanceCorrectionStatus, AttendanceSessionStatus, AttendanceStatus, OvertimeApprovalStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';

import type { Fixture } from './fixture';

export function registerRealMysqlConcurrencyVerification12MandatedScenariosCases2(fixture: Fixture) {
  it('Scenario 6: Correction approval versus check-out (Level 3/4/7/8 locks serialize without deadlocks)', async () => {
    // Ensure clean state: no active session
    await fixture.prisma.attendanceSession.deleteMany({
      where: { userId: fixture.employeeId, status: AttendanceSessionStatus.ACTIVE },
    });

    const dateStr = '2026-09-02';
    const attDate = parseDateOnly(dateStr);

    // Create attendance record with Session 1 (completed) and Session 2 (active)
    const rec = await fixture.prisma.attendanceRecord.create({
      data: {
        userId: fixture.employeeId,
        shiftDefinitionId: fixture.testShiftId,
        attendanceDate: attDate,
        status: AttendanceStatus.PENDING_RECONCILIATION,
        ...fixture.createRecordSnapshotData(dateStr),
        sessions: {
          create: [
            {
              rawCheckInAt: new Date(`${dateStr}T03:30:00.000Z`), // 09:00 IST
              rawCheckOutAt: new Date(`${dateStr}T07:30:00.000Z`), // 13:00 IST
              checkInAt: new Date(`${dateStr}T03:30:00.000Z`),
              checkOutAt: new Date(`${dateStr}T07:30:00.000Z`),
              durationSeconds: 14400,
              status: AttendanceSessionStatus.COMPLETED,
            },
            {
              rawCheckInAt: new Date(`${dateStr}T08:30:00.000Z`), // 14:00 IST
              checkInAt: new Date(`${dateStr}T08:30:00.000Z`),
              status: AttendanceSessionStatus.ACTIVE,
            },
          ],
        },
      },
      include: { sessions: true },
    });
    fixture.createdRecordIds.push(rec.id);

    const session1 = rec.sessions.find((s) => s.status === AttendanceSessionStatus.COMPLETED)!;

    // Create correction request for session 1
    const corr = await fixture.prisma.attendanceCorrectionRequest.create({
      data: {
        attendanceRecordId: rec.id,
        userId: fixture.employeeId,
        attendanceSessionId: session1.id,
        requestedCheckInAt: new Date(`${dateStr}T03:00:00.000Z`), // 08:30 IST
        requestedCheckOutAt: new Date(`${dateStr}T07:30:00.000Z`),
        reason: 'Correct punch in time on session 1',
        status: AttendanceCorrectionStatus.PENDING,
      },
    });

    // Concurrently approve correction for session 1 and checkout session 2
    const [corrRes, outRes] = await Promise.all([
      request(fixture.app.getHttpServer())
        .post(`/api/attendance/corrections/${corr.id}/approve`)
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .send({ managerNotes: 'Approved during checkout race' }),
      request(fixture.app.getHttpServer())
        .post('/api/attendance/check-out')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({ remarks: 'Checkout session 2' }),
    ]);

    // Both should succeed (200 OK) without deadlocks
    expect([corrRes.status, outRes.status]).toEqual([200, 200]);

    // Verify Session 1 updated
    const updatedS1 = await fixture.prisma.attendanceSession.findUniqueOrThrow({
      where: { id: session1.id },
    });
    expect(updatedS1.checkInAt).toEqual(new Date(`${dateStr}T03:00:00.000Z`));
  });

  it('Scenario 7: Correction approval versus reconciliation (Level 3 locks serialize safely without deadlocks)', async () => {
    const dateStr = '2026-09-03';
    const attDate = parseDateOnly(dateStr);

    const rec = await fixture.prisma.attendanceRecord.create({
      data: {
        userId: fixture.employeeId,
        shiftDefinitionId: fixture.testShiftId,
        attendanceDate: attDate,
        status: AttendanceStatus.PENDING_RECONCILIATION,
        ...fixture.createRecordSnapshotData(dateStr),
        sessions: {
          create: {
            rawCheckInAt: new Date(`${dateStr}T03:30:00.000Z`),
            rawCheckOutAt: new Date(`${dateStr}T11:30:00.000Z`),
            checkInAt: new Date(`${dateStr}T03:30:00.000Z`),
            checkOutAt: new Date(`${dateStr}T11:30:00.000Z`),
            durationSeconds: 28800,
            status: AttendanceSessionStatus.COMPLETED,
          },
        },
      },
      include: { sessions: true },
    });
    fixture.createdRecordIds.push(rec.id);

    const session = rec.sessions[0];

    const corr = await fixture.prisma.attendanceCorrectionRequest.create({
      data: {
        attendanceRecordId: rec.id,
        userId: fixture.employeeId,
        attendanceSessionId: session.id,
        requestedCheckInAt: new Date(`${dateStr}T03:30:00.000Z`),
        requestedCheckOutAt: new Date(`${dateStr}T12:30:00.000Z`), // 18:00 IST
        reason: 'Correct checkout time to shift end',
        status: AttendanceCorrectionStatus.PENDING,
      },
    });

    // Concurrently approve correction and trigger reconciliation
    const [corrRes, reconRes] = await Promise.all([
      request(fixture.app.getHttpServer())
        .post(`/api/attendance/corrections/${corr.id}/approve`)
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .send({ managerNotes: 'Approve concurrent with reconciliation' }),
      request(fixture.app.getHttpServer())
        .post('/api/attendance/reconciliation/run')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          targetDate: dateStr,
          forceReconcile: true,
          forceReason: 'Reconcile concurrent with correction test',
        }),
    ]);

    expect([200, 200]).toEqual([corrRes.status, reconRes.status]);
    if (reconRes.body.data?.id) fixture.createdRunIds.push(reconRes.body.data.id);

    // Verify no corrupted attendance record
    const finalRec = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
      where: { id: rec.id },
    });
    expect(finalRec.hasIntegrityAnomaly).toBe(false);
    expect(finalRec.status).toBe(AttendanceStatus.PRESENT);
  });

  it('Scenario 8: Overtime approval versus reconciliation (Level 3 -> 5 locks serialize; overtime duration credited)', async () => {
    const dateStr = '2026-09-04';
    const attDate = parseDateOnly(dateStr);

    const rec = await fixture.prisma.attendanceRecord.create({
      data: {
        userId: fixture.employeeId,
        shiftDefinitionId: fixture.testShiftId,
        attendanceDate: attDate,
        status: AttendanceStatus.PENDING_RECONCILIATION,
        ...fixture.createRecordSnapshotData(dateStr),
        sessions: {
          create: {
            rawCheckInAt: new Date(`${dateStr}T03:30:00.000Z`),
            rawCheckOutAt: new Date(`${dateStr}T14:30:00.000Z`), // 11 hours work
            checkInAt: new Date(`${dateStr}T03:30:00.000Z`),
            checkOutAt: new Date(`${dateStr}T14:30:00.000Z`),
            durationSeconds: 39600,
            status: AttendanceSessionStatus.COMPLETED,
          },
        },
      },
    });
    fixture.createdRecordIds.push(rec.id);

    const otReq = await fixture.prisma.attendanceOvertimeRequest.create({
      data: {
        userId: fixture.employeeId,
        attendanceDate: attDate,
        startTime: new Date(`${dateStr}T12:30:00.000Z`),
        endTime: new Date(`${dateStr}T14:30:00.000Z`),
        reason: 'Production deployment overtime',
        status: OvertimeApprovalStatus.PENDING,
      },
    });
    fixture.createdOvertimeIds.push(otReq.id);

    // Concurrently approve overtime and execute reconciliation
    const [otRes, reconRes] = await Promise.all([
      request(fixture.app.getHttpServer())
        .post(`/api/attendance/overtime/${otReq.id}/approve`)
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .send({ approvedDurationMinutes: 120 }),
      request(fixture.app.getHttpServer())
        .post('/api/attendance/reconciliation/run')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          targetDate: dateStr,
          forceReconcile: true,
          forceReason: 'Reconcile concurrent with overtime approval',
        }),
    ]);

    expect([200, 200]).toEqual([otRes.status, reconRes.status]);
    if (reconRes.body.data?.id) fixture.createdRunIds.push(reconRes.body.data.id);

    // Overtime duration credited
    const updatedRec = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
      where: { id: rec.id },
    });
    expect(updatedRec.verifiedOvertimeSeconds).toBe(7200); // 120 mins = 7200s
  });
}
