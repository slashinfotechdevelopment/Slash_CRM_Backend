import request from 'supertest';
import { AttendanceSessionStatus, AttendanceStatus, OvertimeApprovalStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';

import type { Fixture } from './fixture';
import type { OvertimeRequestLifecycleState } from './overtime-request-lifecycle-state';

export function registerOvertimeRequestLifecycleCases2(fixture: Fixture, scenario: OvertimeRequestLifecycleState) {
  it('1.10 should approve overtime request by authorized manager and trigger recalculation if record exists (200 OK)', async () => {
    // Create an attendance record for employee on 2026-05-01 with actual post-shift work
    const record = await fixture.prisma.attendanceRecord.create({
      data: {
        userId: fixture.employeeId,
        shiftDefinitionId: fixture.testShiftId,
        attendanceDate: parseDateOnly('2026-05-01'),
        status: AttendanceStatus.PENDING_RECONCILIATION,
        shiftStartTimeSnapshot: new Date('2026-05-01T09:00:00.000Z'),
        shiftEndTimeSnapshot: new Date('2026-05-01T18:00:00.000Z'),
        isOvernightSnapshot: false,
        halfDayThresholdSecondsSnapshot: 14400,
        fullDayThresholdSecondsSnapshot: 28800,
        overtimeThresholdSecondsSnapshot: 32400,
        allowMultipleSessionsSnapshot: true,
        breakPolicySnapshot: JSON.stringify({ paidAllowanceMinutes: 60, breakTypes: [] }),
      },
    });
    fixture.createdRecordIds.push(record.id);

    // Session: worked 09:00 to 19:30 (1.5h post-shift work)
    await fixture.prisma.attendanceSession.create({
      data: {
        attendanceRecordId: record.id,
        userId: fixture.employeeId,
        rawCheckInAt: new Date('2026-05-01T09:00:00.000Z'),
        rawCheckOutAt: new Date('2026-05-01T19:30:00.000Z'),
        checkInAt: new Date('2026-05-01T09:00:00.000Z'),
        checkOutAt: new Date('2026-05-01T19:30:00.000Z'),
        durationSeconds: 37800,
        status: 'COMPLETED',
      },
    });

    // Manager approves the overtime request (approved window: 18:00 to 20:00)
    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/overtime/${scenario.testOtId}/approve`)
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .send({ approvedDurationMinutes: 120 })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe(OvertimeApprovalStatus.APPROVED);

    // Verify that deterministic recalculation updated the AttendanceRecord's verifiedOvertimeSeconds
    // Intersection of post-shift work [18:00, 19:30] and approved window [18:00, 20:00] = 5400s (90 mins)
    const updatedRecord = await fixture.prisma.attendanceRecord.findUnique({
      where: { id: record.id },
    });
    expect(updatedRecord?.verifiedOvertimeSeconds).toBe(5400);
  });

  it('1.11 should reject re-approving an already approved overtime request (400 Bad Request)', async () => {
    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/overtime/${scenario.testOtId}/approve`)
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .send({})
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('is no longer pending');
  });

  it('1.12 should reject an overtime request by manager with reason (200 OK)', async () => {
    const newOt = await request(fixture.app.getHttpServer())
      .post('/api/attendance/overtime')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-05-06',
        startTime: '2026-05-06T18:00:00.000Z',
        endTime: '2026-05-06T19:00:00.000Z',
        reason: 'Overtime to be rejected',
      })
      .expect(201);

    fixture.createdOvertimeIds.push(newOt.body.data.id);

    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/overtime/${newOt.body.data.id}/reject`)
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .send({ managerNotes: 'Unplanned budget constraint' })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe(OvertimeApprovalStatus.REJECTED);
  });

  it('1.13 should allow employee to cancel their own pending overtime request (200 OK)', async () => {
    const pendingOt = await request(fixture.app.getHttpServer())
      .post('/api/attendance/overtime')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-05-07',
        startTime: '2026-05-07T18:00:00.000Z',
        endTime: '2026-05-07T19:00:00.000Z',
        reason: 'To be cancelled by employee',
      })
      .expect(201);

    fixture.createdOvertimeIds.push(pendingOt.body.data.id);

    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/overtime/${pendingOt.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({})
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe(OvertimeApprovalStatus.CANCELLED);
  });

  it('1.14 should disallow employee from cancelling another user’s overtime request (403 Forbidden)', async () => {
    const otherOt = await request(fixture.app.getHttpServer())
      .post('/api/attendance/overtime')
      .set('Authorization', `Bearer ${fixture.otherEmployeeToken}`)
      .send({
        attendanceDate: '2026-05-08',
        startTime: '2026-05-08T18:00:00.000Z',
        endTime: '2026-05-08T19:00:00.000Z',
        reason: 'Other employee overtime',
      })
      .expect(201);

    fixture.createdOvertimeIds.push(otherOt.body.data.id);

    // Main employee attempts to cancel other employee's request
    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/overtime/${otherOt.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({})
      .expect(403);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('only cancel your own');
  });

  it('1.15 should reflect approved duration override in the approved interval consumed by calculation service', async () => {
    const record = await fixture.prisma.attendanceRecord.create({
      data: {
        userId: fixture.employeeId,
        shiftDefinitionId: fixture.testShiftId,
        attendanceDate: parseDateOnly('2026-05-22'),
        shiftStartTimeSnapshot: new Date('2026-05-22T03:30:00.000Z'),
        shiftEndTimeSnapshot: new Date('2026-05-22T12:30:00.000Z'), // 18:00 IST
        fullDayThresholdSecondsSnapshot: 8 * 3600,
        halfDayThresholdSecondsSnapshot: 4 * 3600,
        overtimeThresholdSecondsSnapshot: 8 * 3600,
        allowMultipleSessionsSnapshot: false,
        breakPolicySnapshot: JSON.stringify({
          paidAllowanceMinutes: 60,
          autoCloseGraceMinutes: 30,
          breakTypes: [],
        }),
        status: AttendanceStatus.PENDING_RECONCILIATION,
      },
    });
    fixture.createdRecordIds.push(record.id);

    await fixture.prisma.attendanceSession.create({
      data: {
        attendanceRecordId: record.id,
        userId: fixture.employeeId,
        rawCheckInAt: new Date('2026-05-22T03:30:00.000Z'),
        checkInAt: new Date('2026-05-22T03:30:00.000Z'),
        rawCheckOutAt: new Date('2026-05-22T14:30:00.000Z'), // 20:00 IST (2h post shift)
        checkOutAt: new Date('2026-05-22T14:30:00.000Z'),
        status: AttendanceSessionStatus.COMPLETED,
        durationSeconds: 11 * 3600,
      },
    });

    const otReq = await request(fixture.app.getHttpServer())
      .post('/api/attendance/overtime')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-05-22',
        startTime: '2026-05-22T12:30:00.000Z',
        endTime: '2026-05-22T14:30:00.000Z', // 120m
        reason: 'Post-shift deployment override test',
      })
      .expect(201);
    fixture.createdOvertimeIds.push(otReq.body.data.id);

    const approveRes = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/overtime/${otReq.body.data.id}/approve`)
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .send({ approvedDurationMinutes: 60 })
      .expect(200);

    expect(approveRes.body.data.approvedDurationMinutes).toBe(60);
    const updatedRecord = await fixture.prisma.attendanceRecord.findUnique({
      where: { id: record.id },
    });
    // Verified overtime should be exactly 3600 seconds (60 mins), NOT 7200 seconds (120 mins)
    expect(updatedRecord?.verifiedOvertimeSeconds).toBe(3600);
  });
}
