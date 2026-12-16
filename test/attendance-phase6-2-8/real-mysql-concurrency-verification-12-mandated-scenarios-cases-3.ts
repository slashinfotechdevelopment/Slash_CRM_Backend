import request from 'supertest';
import { AnomalyStatus, AttendanceCorrectionStatus, AttendanceSessionStatus, AttendanceStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';
import { AnomalyResolutionAction } from '../../src/modules/attendance/dto/resolve-anomaly.dto';

import type { Fixture } from './fixture';

export function registerRealMysqlConcurrencyVerification12MandatedScenariosCases3(fixture: Fixture) {
  it('Scenario 9: Concurrent overtime requests exceeding the daily limit (Level 5 lock: exactly one 201, one 400)', async () => {
    const dateStr = '2026-09-05';

    // Clean overtime for dateStr
    await fixture.prisma.attendanceOvertimeRequest.deleteMany({
      where: { userId: fixture.employeeId, attendanceDate: parseDateOnly(dateStr) },
    });

    // Daily limit is 240 mins. Concurrently send two 180-min requests (total = 360 mins)
    const [ot1, ot2] = await Promise.all([
      request(fixture.app.getHttpServer())
        .post('/api/attendance/overtime')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({
          attendanceDate: dateStr,
          startTime: `${dateStr}T12:30:00.000Z`,
          endTime: `${dateStr}T15:30:00.000Z`,
          reason: 'Concurrent overtime batch A',
        }),
      request(fixture.app.getHttpServer())
        .post('/api/attendance/overtime')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({
          attendanceDate: dateStr,
          startTime: `${dateStr}T15:30:00.000Z`,
          endTime: `${dateStr}T18:30:00.000Z`,
          reason: 'Concurrent overtime batch B',
        }),
    ]);

    const statuses = [ot1.status, ot2.status].sort();
    expect(statuses).toEqual([201, 400]);

    if (ot1.body.data?.id) fixture.createdOvertimeIds.push(ot1.body.data.id);
    if (ot2.body.data?.id) fixture.createdOvertimeIds.push(ot2.body.data.id);

    // Verify total in database <= 240 mins
    const requestsInDb = await fixture.prisma.attendanceOvertimeRequest.findMany({
      where: { userId: fixture.employeeId, attendanceDate: parseDateOnly(dateStr) },
    });
    expect(requestsInDb.length).toBe(1);
  });

  it('Scenario 10: Concurrent reconciliation runs for the same date and department (serialize cleanly without deadlocks)', async () => {
    const dateStr = '2026-09-06';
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
            rawCheckOutAt: new Date(`${dateStr}T12:30:00.000Z`),
            checkInAt: new Date(`${dateStr}T03:30:00.000Z`),
            checkOutAt: new Date(`${dateStr}T12:30:00.000Z`),
            durationSeconds: 32400,
            status: AttendanceSessionStatus.COMPLETED,
          },
        },
      },
    });
    fixture.createdRecordIds.push(rec.id);

    // Fire 2 concurrent reconciliation requests on same date
    const [recon1, recon2] = await Promise.all([
      request(fixture.app.getHttpServer())
        .post('/api/attendance/reconciliation/run')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          targetDate: dateStr,
          forceReconcile: true,
          forceReason: 'Concurrent reconciliation run 1',
        }),
      request(fixture.app.getHttpServer())
        .post('/api/attendance/reconciliation/run')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          targetDate: dateStr,
          forceReconcile: true,
          forceReason: 'Concurrent reconciliation run 2',
        }),
    ]);

    expect(recon1.status).toBe(200);
    expect(recon2.status).toBe(200);

    if (recon1.body.data?.id) fixture.createdRunIds.push(recon1.body.data.id);
    if (recon2.body.data?.id) fixture.createdRunIds.push(recon2.body.data.id);

    // Verify record is cleanly reconciled with 0 anomalies
    const postRec = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
      where: { id: rec.id },
    });
    expect(postRec.status).toBe(AttendanceStatus.PRESENT);
    expect(postRec.hasIntegrityAnomaly).toBe(false);
  });

  it('Scenario 11: Concurrent anomaly resolution attempts (Level 3 lock: exactly one succeeds, second gets 400)', async () => {
    const dateStr = '2026-09-07';
    const attDate = parseDateOnly(dateStr);

    const rec = await fixture.prisma.attendanceRecord.create({
      data: {
        userId: fixture.employeeId,
        shiftDefinitionId: fixture.testShiftId,
        attendanceDate: attDate,
        status: AttendanceStatus.PENDING_RECONCILIATION,
        hasIntegrityAnomaly: true,
        anomalyType: 'MISSING_CHECK_IN',
        anomalyDetails: 'No check-in punch found',
        ...fixture.createRecordSnapshotData(dateStr),
      },
    });
    fixture.createdRecordIds.push(rec.id);

    // Create persistent anomaly row
    await fixture.prisma.attendanceAnomaly.create({
      data: {
        attendanceRecordId: rec.id,
        anomalyType: 'MISSING_CHECK_IN',
        details: 'No check-in punch found',
        status: AnomalyStatus.ACTIVE,
      },
    });

    // Concurrently fire two resolution attempts (HR and Super Admin)
    const [res1, res2] = await Promise.all([
      request(fixture.app.getHttpServer())
        .post(`/api/attendance/anomalies/${rec.id}/resolve`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          action: AnomalyResolutionAction.RESOLVE,
          notes: 'Super Admin resolves anomaly',
          recalculate: false,
        }),
      request(fixture.app.getHttpServer())
        .post(`/api/attendance/anomalies/${rec.id}/resolve`)
        .set('Authorization', `Bearer ${fixture.hrToken}`)
        .send({
          action: AnomalyResolutionAction.RESOLVE,
          notes: 'HR Manager resolves anomaly',
          recalculate: false,
        }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 400]);

    // Database verification: Anomaly status is RESOLVED and resolved only once
    const anomalies = await fixture.prisma.attendanceAnomaly.findMany({
      where: { attendanceRecordId: rec.id },
    });
    expect(anomalies.length).toBe(1);
    expect(anomalies[0].status).toBe(AnomalyStatus.RESOLVED);
  });

  it('Scenario 12: Recalculation versus correction approval (Level 3/4/5/7/8 locks serialize without deadlocks)', async () => {
    const dateStr = '2026-09-08';
    const attDate = parseDateOnly(dateStr);

    const rec = await fixture.prisma.attendanceRecord.create({
      data: {
        userId: fixture.employeeId,
        shiftDefinitionId: fixture.testShiftId,
        attendanceDate: attDate,
        status: AttendanceStatus.PRESENT,
        ...fixture.createRecordSnapshotData(dateStr),
        sessions: {
          create: {
            rawCheckInAt: new Date(`${dateStr}T03:30:00.000Z`),
            rawCheckOutAt: new Date(`${dateStr}T10:30:00.000Z`), // 7 hours
            checkInAt: new Date(`${dateStr}T03:30:00.000Z`),
            checkOutAt: new Date(`${dateStr}T10:30:00.000Z`),
            durationSeconds: 25200,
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
        requestedCheckOutAt: new Date(`${dateStr}T12:30:00.000Z`), // 9 hours
        reason: 'Correction to full shift duration',
        status: AttendanceCorrectionStatus.PENDING,
      },
    });

    // Concurrently fire recalculate and correction approval
    const [recalcRes, corrRes] = await Promise.all([
      request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${rec.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ isReconciled: true }),
      request(fixture.app.getHttpServer())
        .post(`/api/attendance/corrections/${corr.id}/approve`)
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .send({ managerNotes: 'Approve correction concurrent with recalculation' }),
    ]);

    expect([recalcRes.status, corrRes.status]).toEqual([200, 200]);

    // Verify deterministic final state
    const finalRec = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
      where: { id: rec.id },
    });
    expect(finalRec.status).toBe(AttendanceStatus.PRESENT);
    expect(finalRec.grossWorkingDurationSeconds).toBeGreaterThanOrEqual(25200);
  });
}
