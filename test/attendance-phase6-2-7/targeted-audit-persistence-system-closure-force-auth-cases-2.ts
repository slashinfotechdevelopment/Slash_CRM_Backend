import request from 'supertest';
import { AttendanceSessionStatus, AttendanceStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';

import type { Fixture } from './fixture';

export function registerTargetedAuditPersistenceSystemClosureForceAuthCases2(fixture: Fixture) {
  it('6.5 System-Generated Session Quarantine: Open session quarantine marks status=QUARANTINED, isSystemClosed=true, rawCheckOutAt=null, durationSeconds=0', async () => {
    const dateStr = '2026-08-23';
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
            status: AttendanceSessionStatus.ACTIVE, // open active session
          },
        },
      },
    });
    fixture.createdRecordIds.push(rec.id);

    await request(fixture.app.getHttpServer())
      .post('/api/attendance/reconciliation/run')
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({
        targetDate: dateStr,
        forceReconcile: true,
        forceReason: 'Audit system-generated session quarantine test',
      })
      .expect(200);

    // Inspect session
    const sessionRec = await fixture.prisma.attendanceSession.findFirstOrThrow({
      where: { attendanceRecordId: rec.id },
    });

    expect(sessionRec.status).toBe(AttendanceSessionStatus.QUARANTINED);
    expect(sessionRec.isSystemClosed).toBe(true);
    expect(sessionRec.systemClosureReason).toBe('EOD_RECONCILIATION_QUARANTINE');
    expect(sessionRec.rawCheckOutAt).toBeNull(); // never fabricated
    expect(sessionRec.checkOutAt).toBeNull();
    expect(sessionRec.durationSeconds).toBe(0);

    // Parent record must NOT be marked PRESENT
    const updatedRec = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
      where: { id: rec.id },
    });
    expect(updatedRec.status).not.toBe(AttendanceStatus.PRESENT);
    expect(updatedRec.status).toBe(AttendanceStatus.PENDING_RECONCILIATION);
    expect(updatedRec.hasIntegrityAnomaly).toBe(true);
  });

  it('6.6 Force Reconciliation Authorization: Unauthorized employee and manager without permission receive 403 Forbidden', async () => {
    const dateStr = '2026-08-24';

    // 1. Employee lacks attendance.reconcile -> 403
    await request(fixture.app.getHttpServer())
      .post('/api/attendance/reconciliation/run')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        targetDate: dateStr,
        forceReconcile: true,
        forceReason: 'Unauthorized employee force attempt',
      })
      .expect(403);

    const permission = await fixture.prisma.permission.findUniqueOrThrow({
      where: { code: 'attendance.force_reconcile' },
    });
    const override = await fixture.prisma.userPermission.create({
      data: { userId: fixture.hrId, permissionId: permission.id, effect: 'DENY' },
    });
    try {
      const hrRes = await request(fixture.app.getHttpServer())
        .post('/api/attendance/reconciliation/run')
        .set('Authorization', 'Bearer ' + fixture.hrToken)
        .send({ targetDate: dateStr, forceReconcile: true, forceReason: 'HR force denied explicitly' })
        .expect(403);
      expect(hrRes.body.message).toMatch(/attendance\.force_reconcile/i);
    } finally {
      await fixture.prisma.userPermission.delete({ where: { userId_permissionId: { userId: override.userId, permissionId: override.permissionId } } });
    }
  });

  it('6.7 Force Reconciliation Validation: Missing or short forceReason (<5 chars) returns 400 Bad Request', async () => {
    const dateStr = '2026-08-24';

    // 1. Missing forceReason
    const res1 = await request(fixture.app.getHttpServer())
      .post('/api/attendance/reconciliation/run')
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({
        targetDate: dateStr,
        forceReconcile: true,
      })
      .expect(400);

    expect(res1.body.message).toMatch(/forceReason is required and must be at least 5 characters/i);

    // 2. Short forceReason (< 5 chars)
    const res2 = await request(fixture.app.getHttpServer())
      .post('/api/attendance/reconciliation/run')
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({
        targetDate: dateStr,
        forceReconcile: true,
        forceReason: 'tiny',
      })
      .expect(400);

    expect(res2.body.message).toMatch(/forceReason is required and must be at least 5 characters/i);
  });

  it('6.8 Authorized Force Reconciliation: Bypasses cutoff, enforces all integrity checks, and logs execution audit record', async () => {
    const dateStr = '2026-12-25';
    const attDate = parseDateOnly(dateStr);

    // Future shift cutoff (hours ahead of server time)
    const futureRecord = await fixture.prisma.attendanceRecord.create({
      data: {
        userId: fixture.employeeId,
        shiftDefinitionId: fixture.testShiftId,
        attendanceDate: attDate,
        status: AttendanceStatus.PENDING_RECONCILIATION,
        shiftStartTimeSnapshot: new Date('2026-12-25T03:30:00.000Z'),
        shiftEndTimeSnapshot: new Date('2026-12-25T12:30:00.000Z'), // Far in future from server time
        halfDayThresholdSecondsSnapshot: 14400,
        fullDayThresholdSecondsSnapshot: 28800,
        overtimeThresholdSecondsSnapshot: 32400,
        allowMultipleSessionsSnapshot: true,
        breakPolicySnapshot: JSON.stringify({
          paidAllowanceMinutes: 60,
          autoCloseGraceMinutes: 30,
          breakTypes: [],
        }),
      },
    });
    fixture.createdRecordIds.push(futureRecord.id);

    // Reconciling without force throws 400 Bad Request (before cutoff)
    await request(fixture.app.getHttpServer())
      .post('/api/attendance/reconciliation/run')
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({
        targetDate: dateStr,
        forceReconcile: false,
      })
      .expect(400);

    // Authorized SuperAdmin force reconciliation succeeds
    const forceRes = await request(fixture.app.getHttpServer())
      .post('/api/attendance/reconciliation/run')
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({
        targetDate: dateStr,
        forceReconcile: true,
        forceReason: 'Executive authorized payroll run cutoff override',
      })
      .expect(200);

    const runId = forceRes.body.data.id;
    fixture.createdRunIds.push(runId);

    // Verify Audit record was logged
    const auditLog = await fixture.prisma.auditLog.findFirst({
      where: {
        entityType: 'AttendanceReconciliationRun',
        entityId: runId,
        actorUserId: fixture.superAdminId,
      },
    });

    expect(auditLog).toBeDefined();
    expect(auditLog?.action).toBe('CREATE');
    const newVals =
      typeof auditLog?.newValues === 'string'
        ? JSON.parse(auditLog.newValues)
        : auditLog?.newValues;
    expect(newVals.forceReconcile).toBe(true);
    expect(newVals.forceReason).toBe('Executive authorized payroll run cutoff override');
    expect(newVals.targetDate).toBe(dateStr);

    // Verify forced reconciliation STILL executed integrity checks: missing check-in quarantined
    const postRec = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
      where: { id: futureRecord.id },
    });
    expect(postRec.hasIntegrityAnomaly).toBe(true);
    expect(postRec.anomalyType).toBe('MISSING_CHECK_IN');
    expect(postRec.status).toBe(AttendanceStatus.PENDING_RECONCILIATION);
  });
}
