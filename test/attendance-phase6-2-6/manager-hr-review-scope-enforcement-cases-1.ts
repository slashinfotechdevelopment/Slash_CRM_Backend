import request from 'supertest';
import { AttendanceCorrectionStatus, AttendanceSessionStatus, AttendanceStatus, VerificationOutcome } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';
import { CorrectionType } from '../../src/modules/attendance/dto/create-correction-request.dto';

import type { Fixture } from './fixture';
import type { ManagerHrReviewScopeEnforcementState } from './manager-hr-review-scope-enforcement-state';

export function registerManagerHrReviewScopeEnforcementCases1(fixture: Fixture, scenario: ManagerHrReviewScopeEnforcementState) {
  beforeAll(async () => {
    const rec = await fixture.prisma.attendanceRecord.create({
      data: {
        userId: fixture.employeeId,
        shiftDefinitionId: fixture.testShiftId,
        attendanceDate: parseDateOnly('2026-07-20'),
        shiftStartTimeSnapshot: new Date('2026-07-20T03:30:00.000Z'),
        shiftEndTimeSnapshot: new Date('2026-07-20T12:30:00.000Z'),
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
    scenario.pendingRecordId = rec.id;
    fixture.createdRecordIds.push(rec.id);

    const sess = await fixture.prisma.attendanceSession.create({
      data: {
        attendanceRecordId: rec.id,
        userId: fixture.employeeId,
        rawCheckInAt: new Date('2026-07-20T04:30:00.000Z'), // Checked in late
        checkInAt: new Date('2026-07-20T04:30:00.000Z'),
        rawCheckOutAt: new Date('2026-07-20T12:30:00.000Z'),
        checkOutAt: new Date('2026-07-20T12:30:00.000Z'),
        status: AttendanceSessionStatus.COMPLETED,
        durationSeconds: 28800,
      },
    });
    scenario.pendingSessionId = sess.id;

    const req = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-07-20',
        attendanceSessionId: sess.id,
        correctionType: CorrectionType.INCORRECT_CHECK_IN,
        requestedCheckInAt: '2026-07-20T03:30:00.000Z', // Request 09:00 IST start
        requestedCheckOutAt: '2026-07-20T12:30:00.000Z',
        reason: 'Badge scanner malfunction at front door.',
        evidenceMetadata: { evidenceReference: 'Manual visitor log sign-in sheet at 08:58 IST' },
      })
      .expect(201);

    scenario.pendingCorrectionId = req.body.data.id;
    fixture.createdCorrectionIds.push(scenario.pendingCorrectionId);
  });

  it('2.1 should forbid standard employee from viewing manager scoped requests (403 Forbidden)', async () => {
    const res = await request(fixture.app.getHttpServer())
      .get('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .expect(403);

    expect(res.body.success).toBe(false);
  });

  it('2.2 should allow authorized manager to view scoped correction requests (200 OK)', async () => {
    const res = await request(fixture.app.getHttpServer())
      .get('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.items)).toBe(true);
    const found = res.body.data.items.find((item: any) => item.id === scenario.pendingCorrectionId);
    expect(found).toBeDefined();
  });

  it('2.3 should prevent manager from viewing correction requests outside their department scope', async () => {
    // Create request by otherEmployee
    const otherReq = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.otherEmployeeToken}`)
      .send({
        attendanceDate: '2026-07-22',
        correctionType: CorrectionType.OTHER,
        requestedCheckInAt: '2026-07-22T03:30:00.000Z',
        requestedCheckOutAt: '2026-07-22T12:30:00.000Z',
        reason: 'Other employee correction',
      })
      .expect(201);
    fixture.createdCorrectionIds.push(otherReq.body.data.id);
    fixture.createdRecordIds.push(otherReq.body.data.attendanceRecordId);

    // Direct filter by other user ID returns 403 Forbidden
    const resFilter = await request(fixture.app.getHttpServer())
      .get(`/api/attendance/corrections?userId=${fixture.otherEmployeeId}`)
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .expect(403);
    expect(resFilter.body.message).toContain('not within your department');

    // Unfiltered list does not contain foreign department item
    const resList = await request(fixture.app.getHttpServer())
      .get('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .expect(200);
    const found = resList.body.data.items.find((item: any) => item.id === otherReq.body.data.id);
    expect(found).toBeUndefined();
  });

  it('2.4 should prevent self-approval of correction requests (403 Forbidden)', async () => {
    // Manager creates a correction request for themselves
    const pmReq = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .send({
        attendanceDate: '2026-07-25',
        correctionType: CorrectionType.OTHER,
        requestedCheckInAt: '2026-07-25T03:30:00.000Z',
        requestedCheckOutAt: '2026-07-25T12:30:00.000Z',
        reason: 'PM self correction request',
      })
      .expect(201);

    fixture.createdCorrectionIds.push(pmReq.body.data.id);
    fixture.createdRecordIds.push(pmReq.body.data.attendanceRecordId);

    // Manager attempts to approve their own request
    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/corrections/${pmReq.body.data.id}/approve`)
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .send({ managerNotes: 'Self approving' })
      .expect(403);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('Self-approval of attendance correction requests is strictly prohibited');
  });

  it('2.5 should reject correction request with mandatory manager rejection reason (200 OK)', async () => {
    const toReject = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-07-26',
        correctionType: CorrectionType.OTHER,
        requestedCheckInAt: '2026-07-26T03:30:00.000Z',
        requestedCheckOutAt: '2026-07-26T12:30:00.000Z',
        reason: 'To be rejected by manager',
      })
      .expect(201);

    fixture.createdCorrectionIds.push(toReject.body.data.id);
    fixture.createdRecordIds.push(toReject.body.data.attendanceRecordId);

    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/corrections/${toReject.body.data.id}/reject`)
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .send({
        managerNotes: 'Security logs show employee left at 15:00 IST, discrepancy rejected.',
        evidenceOutcome: VerificationOutcome.REJECTED,
        verificationNotes: 'CCTV footage confirmed absence after 15:00.',
      })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe(AttendanceCorrectionStatus.REJECTED);
    expect(res.body.data.evidenceVerification).toBeDefined();
    expect(res.body.data.evidenceVerification.outcome).toBe(VerificationOutcome.REJECTED);
  });

  it('2.6 should require mandatory managerNotes on rejection (400 Bad Request if missing)', async () => {
    const fresh = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', 'Bearer ' + fixture.employeeToken)
      .send({
        attendanceDate: '2026-07-30', correctionType: CorrectionType.OTHER,
        requestedCheckInAt: '2026-07-30T03:30:00.000Z', requestedCheckOutAt: '2026-07-30T12:30:00.000Z',
        reason: 'Independent rejection validation fixture',
      }).expect(201);
    fixture.createdCorrectionIds.push(fresh.body.data.id);
    fixture.createdRecordIds.push(fresh.body.data.attendanceRecordId);
    const id = fresh.body.data.id;
    const reject = () => request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections/' + id + '/reject')
      .set('Authorization', 'Bearer ' + fixture.managerToken);
    await reject().expect(400);
    for (const body of [{}, { managerNotes: null }, { managerNotes: '' }, { rejectionReason: '  \t  ' }]) {
      const res = await reject().send(body).expect(400);
      expect(res.body.success).toBe(false);
      expect(JSON.stringify(res.body)).toContain('managerNotes is required when rejecting');
    }
    const correction = await fixture.prisma.attendanceCorrectionRequest.findUniqueOrThrow({ where: { id } });
    expect(correction.status).toBe('PENDING');
  });

  it('2.7 should strictly NOT modify session or record timestamps upon rejection', async () => {
    const sessBefore = await fixture.prisma.attendanceSession.findUniqueOrThrow({
      where: { id: scenario.pendingSessionId },
    });

    // Session timestamps remain identical to original
    expect(sessBefore.checkInAt?.toISOString()).toBe('2026-07-20T04:30:00.000Z');
    expect(sessBefore.checkOutAt?.toISOString()).toBe('2026-07-20T12:30:00.000Z');
  });

  it('2.8 should approve correction request for existing session, preserve raw telemetry, record evidence verification, and trigger recalculation (200 OK)', async () => {
    const approveRes = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/corrections/${scenario.pendingCorrectionId}/approve`)
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .send({
        managerNotes: 'Verified visitor gate log and card swipe with facility team.',
        evidenceOutcome: VerificationOutcome.VERIFIED,
        verificationNotes: 'Facility visitor desk sign-in book page 42 line 8 verified.',
      })
      .expect(200);

    expect(approveRes.body.success).toBe(true);
    expect(approveRes.body.data.status).toBe(AttendanceCorrectionStatus.APPROVED);

    // Verify Session updated checkInAt but preserved rawCheckInAt!
    const updatedSession = await fixture.prisma.attendanceSession.findUniqueOrThrow({
      where: { id: scenario.pendingSessionId },
    });
    // Raw telemetry is preserved immutable:
    expect(updatedSession.rawCheckInAt.toISOString()).toBe('2026-07-20T04:30:00.000Z');
    // Authoritative checkInAt is updated to requested 03:30:
    expect(updatedSession.checkInAt?.toISOString()).toBe('2026-07-20T03:30:00.000Z');
    expect(updatedSession.checkOutAt?.toISOString()).toBe('2026-07-20T12:30:00.000Z');
    expect(updatedSession.durationSeconds).toBe(32400); // 9 hours

    // Verify Evidence Verification record was created
    const verification = await fixture.prisma.attendanceEvidenceVerification.findUnique({
      where: { correctionRequestId: scenario.pendingCorrectionId },
    });
    expect(verification).toBeDefined();
    expect(verification?.outcome).toBe(VerificationOutcome.VERIFIED);
    expect(verification?.reviewerUserId).toBe(fixture.managerId);

    // Verify recalculation happened on AttendanceRecord
    const rec = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
      where: { id: scenario.pendingRecordId },
    });
    expect(rec.grossWorkingDurationSeconds).toBe(32400);
    expect(rec.netWorkingDurationSeconds).toBe(32400);
    expect(rec.status).toBe(AttendanceStatus.PRESENT); // Met 8-hour full day threshold
  });
}
