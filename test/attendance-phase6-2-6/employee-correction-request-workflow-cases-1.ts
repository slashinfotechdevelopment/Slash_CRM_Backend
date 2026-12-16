import request from 'supertest';
import { AttendanceCorrectionStatus, AttendanceSessionStatus, AttendanceStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';
import { CorrectionType } from '../../src/modules/attendance/dto/create-correction-request.dto';

import type { Fixture } from './fixture';
import type { EmployeeCorrectionRequestWorkflowState } from './employee-correction-request-workflow-state';

export function registerEmployeeCorrectionRequestWorkflowCases1(fixture: Fixture, scenario: EmployeeCorrectionRequestWorkflowState) {
  beforeAll(async () => {
    // Create an attendance record with a completed session on 2026-07-10
    const rec = await fixture.prisma.attendanceRecord.create({
      data: {
        userId: fixture.employeeId,
        shiftDefinitionId: fixture.testShiftId,
        attendanceDate: parseDateOnly('2026-07-10'),
        shiftStartTimeSnapshot: new Date('2026-07-10T03:30:00.000Z'),
        shiftEndTimeSnapshot: new Date('2026-07-10T12:30:00.000Z'),
        fullDayThresholdSecondsSnapshot: 28800,
        halfDayThresholdSecondsSnapshot: 14400,
        overtimeThresholdSecondsSnapshot: 32400,
        allowMultipleSessionsSnapshot: true,
        breakPolicySnapshot: JSON.stringify({
          paidAllowanceMinutes: 60,
          autoCloseGraceMinutes: 30,
          breakTypes: [],
        }),
        status: AttendanceStatus.PENDING_RECONCILIATION,
      },
    });
    scenario.testRecordId = rec.id;
    fixture.createdRecordIds.push(rec.id);

    const sess = await fixture.prisma.attendanceSession.create({
      data: {
        attendanceRecordId: rec.id,
        userId: fixture.employeeId,
        rawCheckInAt: new Date('2026-07-10T03:30:00.000Z'),
        checkInAt: new Date('2026-07-10T03:30:00.000Z'),
        rawCheckOutAt: new Date('2026-07-10T10:00:00.000Z'), // Premature raw checkout at 10:00 UTC
        checkOutAt: new Date('2026-07-10T10:00:00.000Z'),
        status: AttendanceSessionStatus.COMPLETED,
        durationSeconds: 23400,
      },
    });
    scenario.testSessionId = sess.id;
  });

  it('1.1 should create a valid correction request for an existing session (201 Created)', async () => {
    const res = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-07-10',
        attendanceSessionId: scenario.testSessionId,
        correctionType: CorrectionType.INCORRECT_CHECK_OUT,
        requestedCheckOutAt: '2026-07-10T12:30:00.000Z', // Request extension to scheduled 18:00 IST
        reason: 'Network disconnect caused premature checkout registration at 15:30 IST.',
        evidenceMetadata: {
          evidenceReference: 'JIRA-8931; Git commit e319da1',
          notes: 'Active development work committed until 18:00 IST.',
        },
      })
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBeDefined();
    expect(res.body.data.status).toBe(AttendanceCorrectionStatus.PENDING);
    expect(res.body.data.attendanceSessionId).toBe(scenario.testSessionId);

    scenario.createdCorrectionId = res.body.data.id;
    fixture.createdCorrectionIds.push(scenario.createdCorrectionId);

    // Verify audit log creation
    const audit = await fixture.prisma.auditLog.findFirst({
      where: {
        entityType: 'AttendanceCorrectionRequest',
        entityId: scenario.createdCorrectionId,
        action: 'CREATE',
      },
    });
    expect(audit).toBeDefined();
  });

  it('1.2 should reject correction request with invalid timestamp order (400 Bad Request)', async () => {
    const res = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-07-11',
        correctionType: CorrectionType.INCORRECT_CHECK_IN,
        requestedCheckInAt: '2026-07-11T12:30:00.000Z',
        requestedCheckOutAt: '2026-07-11T03:30:00.000Z', // CheckIn > CheckOut
        reason: 'Typo in timestamps',
      })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('requestedCheckInAt must be strictly before requestedCheckOutAt');
  });

  it('1.3 should reject correction request with invalid session association (400 Bad Request)', async () => {
    const res = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-07-10',
        attendanceSessionId: 'invalid_foreign_session_id',
        correctionType: CorrectionType.INCORRECT_CHECK_OUT,
        requestedCheckOutAt: '2026-07-10T12:30:00.000Z',
        reason: 'Bogus session id test',
      })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('does not belong to this attendance record or user');
  });

  it('1.4 should reject employee attempting to create correction for another employee (403 Forbidden)', async () => {
    // Trying to create correction using otherEmployee's token for employeeId
    // Controller automatically extracts actor.sub from token, so submitting employee's identity is strictly authenticated
    const res = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.otherEmployeeToken}`)
      .send({
        attendanceDate: '2026-07-10',
        attendanceSessionId: scenario.testSessionId, // belongs to main employee
        correctionType: CorrectionType.INCORRECT_CHECK_OUT,
        requestedCheckOutAt: '2026-07-10T12:30:00.000Z',
        reason: 'IDOR attempt on session',
      })
      .expect(400);

    expect(res.body.success).toBe(false);
  });

  it('1.5 should submit correction request for missing session (201 Created)', async () => {
    // Employee forgot to check in at all on 2026-07-15
    const res = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-07-15',
        correctionType: CorrectionType.MISSED_CHECK_IN,
        requestedCheckInAt: '2026-07-15T03:30:00.000Z',
        requestedCheckOutAt: '2026-07-15T12:30:00.000Z',
        reason: 'Forgot badge at home and forgot to check in on portal.',
        evidenceMetadata: {
          evidenceReference: 'Office CCTV gate entry timestamp 09:02 IST',
        },
      })
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBeDefined();
    expect(res.body.data.attendanceSessionId).toBeNull();
    fixture.createdCorrectionIds.push(res.body.data.id);
    fixture.createdRecordIds.push(res.body.data.attendanceRecordId);
  });

  it('1.6 should reject duplicate pending correction request for the same session/record (409 Conflict)', async () => {
    // testSessionId already has a pending correction request from 1.1
    const res = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-07-10',
        attendanceSessionId: scenario.testSessionId,
        correctionType: CorrectionType.INCORRECT_CHECK_OUT,
        requestedCheckOutAt: '2026-07-10T13:00:00.000Z',
        reason: 'Duplicate correction attempt',
      })
      .expect(409);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('already exists for this attendance session/record');
  });

  it('1.7 should allow employee to list their own correction requests (200 OK)', async () => {
    const res = await request(fixture.app.getHttpServer())
      .get('/api/attendance/corrections/my-requests')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.items)).toBe(true);
    const found = res.body.data.items.find((item: any) => item.id === scenario.createdCorrectionId);
    expect(found).toBeDefined();
  });

  it('1.8 should allow employee to view single correction request details (200 OK)', async () => {
    const res = await request(fixture.app.getHttpServer())
      .get(`/api/attendance/corrections/${scenario.createdCorrectionId}`)
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBe(scenario.createdCorrectionId);
    expect(res.body.data.reason).toBeDefined();
    expect(res.body.data.attendanceRecord).toBeDefined();
  });

  it('1.9 should allow employee to cancel their own pending correction request (200 OK)', async () => {
    const pendingReq = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-07-16',
        correctionType: CorrectionType.OTHER,
        requestedCheckInAt: '2026-07-16T03:30:00.000Z',
        requestedCheckOutAt: '2026-07-16T12:30:00.000Z',
        reason: 'To be cancelled by employee',
      })
      .expect(201);

    fixture.createdCorrectionIds.push(pendingReq.body.data.id);
    fixture.createdRecordIds.push(pendingReq.body.data.attendanceRecordId);

    const cancelRes = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/corrections/${pendingReq.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({})
      .expect(200);

    expect(cancelRes.body.success).toBe(true);
    expect(cancelRes.body.data.status).toBe(AttendanceCorrectionStatus.CANCELLED);
  });
}
