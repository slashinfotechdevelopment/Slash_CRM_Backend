import request from 'supertest';
import { AnomalyStatus, AttendanceSessionStatus, AttendanceStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';
import { AnomalyResolutionAction } from '../../src/modules/attendance/dto/resolve-anomaly.dto';

import type { Fixture } from './fixture';

export function registerTargetedAuditPersistenceSystemClosureForceAuthCases1(fixture: Fixture) {
  it('6.1 Multi-Anomaly Persistence: Multiple simultaneous anomalies persist individual AttendanceAnomaly records', async () => {
    const dateStr = '2026-08-20';
    const attDate = parseDateOnly(dateStr);

    // Create record with:
    // 1 active session (not checked out) -> triggers OPEN_SESSION
    // 1 open break (endedAt: null) -> triggers OPEN_BREAK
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
            checkInAt: new Date(`${dateStr}T03:30:00.000Z`),
            status: AttendanceSessionStatus.ACTIVE,
          },
        },
        breaks: {
          create: {
            breakTypeId: 'LUNCH',
            startedAt: new Date(`${dateStr}T07:00:00.000Z`),
            endedAt: null,
          },
        },
      },
    });
    fixture.createdRecordIds.push(rec.id);

    // Reconcile
    const runRes = await request(fixture.app.getHttpServer())
      .post('/api/attendance/reconciliation/run')
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({
        targetDate: dateStr,
        forceReconcile: true,
        forceReason: 'Audit multi-anomaly test verification',
      })
      .expect(200);

    if (runRes.body.data?.id) fixture.createdRunIds.push(runRes.body.data.id);

    // 1. Check parent record
    const updatedRec = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
      where: { id: rec.id },
    });
    expect(updatedRec.hasIntegrityAnomaly).toBe(true);
    expect(updatedRec.status).toBe(AttendanceStatus.PENDING_RECONCILIATION);
    expect(updatedRec.anomalyDetails).toContain('OPEN_SESSION');
    expect(updatedRec.anomalyDetails).toContain('OPEN_BREAK');

    // 2. Check individual persistent AttendanceAnomaly rows in attendance_anomalies
    const persistedAnomalies = await fixture.prisma.attendanceAnomaly.findMany({
      where: { attendanceRecordId: rec.id },
      orderBy: { anomalyType: 'asc' },
    });

    expect(persistedAnomalies.length).toBe(2);
    const types = persistedAnomalies.map((a) => a.anomalyType);
    expect(types).toContain('OPEN_SESSION');
    expect(types).toContain('OPEN_BREAK');
    for (const a of persistedAnomalies) {
      expect(a.status).toBe(AnomalyStatus.ACTIVE);
      expect(a.detectedAt).toBeDefined();
      expect(a.details).toBeTruthy();
    }
  });

  it('6.2 Anomaly Traceability: Resolution preserves historical anomaly classification and sets resolved status', async () => {
    const dateStr = '2026-08-20';
    const rec = await fixture.prisma.attendanceRecord.findFirstOrThrow({
      where: { userId: fixture.employeeId, attendanceDate: parseDateOnly(dateStr) },
    });

    // Resolve the anomaly
    const resolveRes = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/anomalies/${rec.id}/resolve`)
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({
        action: AnomalyResolutionAction.RESOLVE,
        notes: 'HR verified employee submitted paper punch slip',
        recalculate: false,
      })
      .expect(200);

    expect(resolveRes.body.data.hasIntegrityAnomaly).toBe(false);

    // Verify persistent anomaly rows in database are NOT deleted, but updated to RESOLVED
    const historicalAnomalies = await fixture.prisma.attendanceAnomaly.findMany({
      where: { attendanceRecordId: rec.id },
    });

    expect(historicalAnomalies.length).toBe(2);
    for (const a of historicalAnomalies) {
      expect(a.status).toBe(AnomalyStatus.RESOLVED);
      expect(a.resolvedAt).toBeDefined();
      expect(a.resolvedByUserId).toBe(fixture.superAdminId);
      expect(a.resolutionNotes).toBe('HR verified employee submitted paper punch slip');
      // Crucial: original anomaly classification is preserved!
      expect(['OPEN_SESSION', 'OPEN_BREAK']).toContain(a.anomalyType);
    }
  });

  it('6.3 Idempotency: Rerunning reconciliation on anomalous record does not duplicate active anomalies', async () => {
    const dateStr = '2026-08-21';
    const attDate = parseDateOnly(dateStr);

    const rec = await fixture.prisma.attendanceRecord.create({
      data: {
        userId: fixture.employeeId,
        shiftDefinitionId: fixture.testShiftId,
        attendanceDate: attDate,
        status: AttendanceStatus.PENDING_RECONCILIATION,
        ...fixture.createRecordSnapshotData(dateStr),
        // No sessions -> MISSING_CHECK_IN
      },
    });
    fixture.createdRecordIds.push(rec.id);

    // First run
    const run1 = await request(fixture.app.getHttpServer())
      .post('/api/attendance/reconciliation/run')
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({
        targetDate: dateStr,
        forceReconcile: true,
        forceReason: 'Audit idempotency test run 1',
      })
      .expect(200);
    if (run1.body.data?.id) fixture.createdRunIds.push(run1.body.data.id);

    const anomaliesRun1 = await fixture.prisma.attendanceAnomaly.findMany({
      where: { attendanceRecordId: rec.id },
    });
    expect(anomaliesRun1.length).toBe(1);
    expect(anomaliesRun1[0].anomalyType).toBe('MISSING_CHECK_IN');

    // Second run (rerun)
    const run2 = await request(fixture.app.getHttpServer())
      .post('/api/attendance/reconciliation/run')
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({
        targetDate: dateStr,
        forceReconcile: true,
        forceReason: 'Audit idempotency test run 2 rerun',
      })
      .expect(200);
    if (run2.body.data?.id) fixture.createdRunIds.push(run2.body.data.id);

    const anomaliesRun2 = await fixture.prisma.attendanceAnomaly.findMany({
      where: { attendanceRecordId: rec.id },
    });
    // MUST NOT create duplicate anomaly rows!
    expect(anomaliesRun2.length).toBe(1);
    expect(anomaliesRun2[0].id).toBe(anomaliesRun1[0].id);
    expect(anomaliesRun2[0].status).toBe(AnomalyStatus.ACTIVE);
  });

  it('6.4 System-Generated Break Closure: Technical closure marks isSystemClosed=true, rawEndedAt=null, zero duration, and calculation continues to flag anomaly', async () => {
    const dateStr = '2026-08-22';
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
            checkInAt: new Date(`${dateStr}T03:30:00.000Z`),
            rawCheckOutAt: new Date(`${dateStr}T12:30:00.000Z`),
            checkOutAt: new Date(`${dateStr}T12:30:00.000Z`),
            durationSeconds: 32400,
            status: AttendanceSessionStatus.COMPLETED,
          },
        },
        breaks: {
          create: {
            breakTypeId: 'TEA',
            startedAt: new Date(`${dateStr}T06:00:00.000Z`),
            endedAt: null, // open break
          },
        },
      },
    });
    fixture.createdRecordIds.push(rec.id);

    // Reconcile
    await request(fixture.app.getHttpServer())
      .post('/api/attendance/reconciliation/run')
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({
        targetDate: dateStr,
        forceReconcile: true,
        forceReason: 'Audit system-generated break closure test',
      })
      .expect(200);

    // Inspect persisted break
    const breakRec = await fixture.prisma.attendanceBreak.findFirstOrThrow({
      where: { attendanceRecordId: rec.id },
    });

    expect(breakRec.isSystemClosed).toBe(true);
    expect(breakRec.systemClosureReason).toBe('EOD_RECONCILIATION_AUTO_CLOSE');
    expect(breakRec.rawEndedAt).toBeNull(); // telemetry preserved: no fake punch!
    expect(breakRec.endedAt).toEqual(breakRec.startedAt); // technical closure
    expect(breakRec.paidDurationSeconds).toBe(0); // zero unverified duration
    expect(breakRec.unpaidDurationSeconds).toBe(0);

    // Calculation engine verifies this record has integrity anomaly because of system closure
    const updatedRec = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
      where: { id: rec.id },
    });
    expect(updatedRec.hasIntegrityAnomaly).toBe(true);
    expect(updatedRec.status).toBe(AttendanceStatus.PENDING_RECONCILIATION);
  });
}
