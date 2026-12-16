import request from 'supertest';
import { AttendanceCorrectionStatus, AttendanceSessionStatus, AttendanceStatus, VerificationOutcome } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';
import { CorrectionType } from '../../src/modules/attendance/dto/create-correction-request.dto';

import type { Fixture } from './fixture';
import type { ManagerHrReviewScopeEnforcementState } from './manager-hr-review-scope-enforcement-state';

export function registerManagerHrReviewScopeEnforcementCases2(fixture: Fixture, scenario: ManagerHrReviewScopeEnforcementState) {
  it('2.9 should approve correction request for missing session and create the session (200 OK)', async () => {
    const missingSessReq = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-07-28',
        correctionType: CorrectionType.MISSED_CHECK_IN,
        requestedCheckInAt: '2026-07-28T03:30:00.000Z',
        requestedCheckOutAt: '2026-07-28T12:30:00.000Z',
        reason: 'Badge forgotten, supervisor verbally notified at morning standup.',
        evidenceMetadata: { evidenceReference: 'Slack standup thread timestamp 09:05 IST' },
      })
      .expect(201);

    fixture.createdCorrectionIds.push(missingSessReq.body.data.id);
    fixture.createdRecordIds.push(missingSessReq.body.data.attendanceRecordId);

    const approveRes = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/corrections/${missingSessReq.body.data.id}/approve`)
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .send({ managerNotes: 'Confirmed attendance via morning Slack standup' })
      .expect(200);

    expect(approveRes.body.success).toBe(true);
    expect(approveRes.body.data.status).toBe(AttendanceCorrectionStatus.APPROVED);

    // Verify new session was created
    const sessions = await fixture.prisma.attendanceSession.findMany({
      where: { attendanceRecordId: missingSessReq.body.data.attendanceRecordId },
    });
    expect(sessions.length).toBe(1);
    expect(sessions[0].status).toBe(AttendanceSessionStatus.COMPLETED);
    expect(sessions[0].durationSeconds).toBe(32400);

    // Verify record recalculated to PRESENT
    const rec = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
      where: { id: missingSessReq.body.data.attendanceRecordId },
    });
    expect(rec.status).toBe(AttendanceStatus.PRESENT);
  });

  it('2.10 should reject re-approving an already approved correction request (400 Bad Request)', async () => {
    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/corrections/${scenario.pendingCorrectionId}/approve`)
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .send({ managerNotes: 'Duplicate approval attempt' })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('no longer pending');
  });

  it('2.11 should reject approval if applying correction causes session interval overlap (400 Bad Request)', async () => {
    // Create a record on 2026-07-29 with two sessions:
    // Session 1: 03:30 - 07:30
    // Session 2: 08:30 - 12:30
    const rec = await fixture.prisma.attendanceRecord.create({
      data: {
        userId: fixture.employeeId,
        shiftDefinitionId: fixture.testShiftId,
        attendanceDate: parseDateOnly('2026-07-29'),
        shiftStartTimeSnapshot: new Date('2026-07-29T03:30:00.000Z'),
        shiftEndTimeSnapshot: new Date('2026-07-29T12:30:00.000Z'),
        fullDayThresholdSecondsSnapshot: 28800,
        halfDayThresholdSecondsSnapshot: 14400,
        overtimeThresholdSecondsSnapshot: 32400,
        allowMultipleSessionsSnapshot: true,
        breakPolicySnapshot: JSON.stringify({ paidAllowanceMinutes: 60, autoCloseGraceMinutes: 30, breakTypes: [] }),
        status: AttendanceStatus.PENDING_RECONCILIATION,
      },
    });
    fixture.createdRecordIds.push(rec.id);

    const sess1 = await fixture.prisma.attendanceSession.create({
      data: {
        attendanceRecordId: rec.id,
        userId: fixture.employeeId,
        rawCheckInAt: new Date('2026-07-29T03:30:00.000Z'),
        checkInAt: new Date('2026-07-29T03:30:00.000Z'),
        rawCheckOutAt: new Date('2026-07-29T07:30:00.000Z'),
        checkOutAt: new Date('2026-07-29T07:30:00.000Z'),
        durationSeconds: 14400,
        status: AttendanceSessionStatus.COMPLETED,
      },
    });

    await fixture.prisma.attendanceSession.create({
      data: {
        attendanceRecordId: rec.id,
        userId: fixture.employeeId,
        rawCheckInAt: new Date('2026-07-29T08:30:00.000Z'),
        checkInAt: new Date('2026-07-29T08:30:00.000Z'),
        rawCheckOutAt: new Date('2026-07-29T12:30:00.000Z'),
        checkOutAt: new Date('2026-07-29T12:30:00.000Z'),
        durationSeconds: 14400,
        status: AttendanceSessionStatus.COMPLETED,
      },
    });

    // Employee requests extending session 1 checkOut to 09:30 (overlaps with session 2!)
    const overlapReq = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-07-29',
        attendanceSessionId: sess1.id,
        correctionType: CorrectionType.INCORRECT_CHECK_OUT,
        requestedCheckOutAt: '2026-07-29T09:30:00.000Z',
        reason: 'Overlap causing request',
      })
      .expect(201);
    fixture.createdCorrectionIds.push(overlapReq.body.data.id);

    // Manager attempts to approve
    const approveRes = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/corrections/${overlapReq.body.data.id}/approve`)
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .send({ managerNotes: 'Attempting invalid overlap approval' })
      .expect(400);

    expect(approveRes.body.success).toBe(false);
    expect(approveRes.body.message).toContain('overlapping attendance sessions');
  });

  it('2.12 should approve break correction, update break timestamps, and trigger recalculation of paid/unpaid durations (200 OK)', async () => {
    // Find the break correction request created in 1.12
    const corr = await fixture.prisma.attendanceCorrectionRequest.findFirstOrThrow({
      where: {
        userId: fixture.employeeId,
        attendanceRecord: { attendanceDate: parseDateOnly('2026-07-02') },
        status: AttendanceCorrectionStatus.PENDING,
      },
    });

    const brkMeta = (corr.evidenceMetadata as any)?.breakCorrection;
    expect(brkMeta).toBeDefined();

    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/corrections/${corr.id}/approve`)
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .send({
        managerNotes: 'Approved corrected break interval',
        evidenceReference: 'CCTV-LOG-20260702-LUNCH',
        evidenceOutcome: VerificationOutcome.VERIFIED,
        verificationNotes: 'Verified badge activity during break period',
      })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe(AttendanceCorrectionStatus.APPROVED);

    // Verify break timestamps in DB
    const updatedBreak = await fixture.prisma.attendanceBreak.findUniqueOrThrow({
      where: { id: brkMeta.attendanceBreakId },
    });
    expect(updatedBreak.startedAt.toISOString()).toBe('2026-07-02T07:15:00.000Z');
    expect(updatedBreak.endedAt?.toISOString()).toBe('2026-07-02T07:45:00.000Z');

    // Verify recalculation updated paid/unpaid durations (30 min break 1 + 30 min break 2 = 60 min paid allowance = 3600s)
    const rec = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
      where: { id: corr.attendanceRecordId },
    });
    expect(rec.paidBreakDurationSeconds).toBe(3600);
  });

  it('2.13 should record evidenceOutcome as INCONCLUSIVE when neither client nor reviewer provides verifiable evidence reference', async () => {
    // Create request without evidence reference
    const corr = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-07-23',
        correctionType: CorrectionType.OTHER,
        requestedCheckInAt: '2026-07-23T03:30:00.000Z',
        requestedCheckOutAt: '2026-07-23T12:30:00.000Z',
        reason: 'No external proof provided',
      })
      .expect(201);
    fixture.createdCorrectionIds.push(corr.body.data.id);
    fixture.createdRecordIds.push(corr.body.data.attendanceRecordId);

    // Reviewer approves without supplying evidenceReference or verification proof
    const approveRes = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/corrections/${corr.body.data.id}/approve`)
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .send({
        managerNotes: 'Approved on good faith without proof',
        // No evidenceReference provided
      })
      .expect(200);

    // Since no evidence was submitted or verified, outcome cannot be falsely VERIFIED
    expect(approveRes.body.data.evidenceVerification.outcome).toBe(VerificationOutcome.INCONCLUSIVE);
  });

  it('2.14 should record evidenceOutcome as VERIFIED when reviewer supplies explicit evidenceReference', async () => {
    const corr = await request(fixture.app.getHttpServer())
      .post('/api/attendance/corrections')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-07-21',
        correctionType: CorrectionType.OTHER,
        requestedCheckInAt: '2026-07-21T03:30:00.000Z',
        requestedCheckOutAt: '2026-07-21T12:30:00.000Z',
        reason: 'Correction with supervisor verification',
      })
      .expect(201);
    fixture.createdCorrectionIds.push(corr.body.data.id);
    fixture.createdRecordIds.push(corr.body.data.attendanceRecordId);

    const approveRes = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/corrections/${corr.body.data.id}/approve`)
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .send({
        managerNotes: 'Verified via biometric system audit log',
        evidenceReference: 'BIOMETRIC-GATE-SWIPE-20260721',
        evidenceOutcome: VerificationOutcome.VERIFIED,
        verificationNotes: 'Cross-checked biometric server log entries',
      })
      .expect(200);

    expect(approveRes.body.data.evidenceVerification.outcome).toBe(VerificationOutcome.VERIFIED);
    expect(approveRes.body.data.evidenceVerification.evidenceReference).toBe('BIOMETRIC-GATE-SWIPE-20260721');
  });
}
