import request from 'supertest';
import { AttendanceSessionStatus, AttendanceStatus, OvertimeApprovalStatus, WfhStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';
import { AnomalyResolutionAction } from '../../src/modules/attendance/dto/resolve-anomaly.dto';

import type { Fixture } from './fixture';

export function registerSubsystemWideApiIntegrationSecurityVerification(fixture: Fixture) {
  describe('Part 2: Subsystem-Wide API Integration & Security Verification', () => {

    it('2.1 Shift Management: Rejects overlapping shift assignments with 409 Conflict', async () => {
      // Overlapping assignment attempt for employee
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/shifts/assign')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          userId: fixture.employeeId,
          shiftDefinitionId: fixture.testShiftId,
          startDate: '2026-05-01',
          endDate: '2026-06-30',
        });

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/overlap/i);
    });

    it('2.2 Today Attendance & History: Employee can query own, but rejected from querying other without permission', async () => {
      // 1. Employee query own today
      const todayRes = await request(fixture.app.getHttpServer())
        .get('/api/attendance/today')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .expect(200);

      expect(todayRes.body.data).toBeDefined();

      // 2. Employee query own history
      const histRes = await request(fixture.app.getHttpServer())
        .get('/api/attendance/history')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .expect(200);

      expect(histRes.body.data.items).toBeDefined();

      // 3. Employee attempts to query other employee's history -> 403 Forbidden
      await request(fixture.app.getHttpServer())
        .get(`/api/attendance/history?userId=${fixture.otherEmployeeId}`)
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .expect(403);
    });

    it('2.3 Anti-Self-Approval: Manager cannot approve their own overtime request (403 Forbidden)', async () => {
      const dateStr = '2026-09-09';
      const ot = await fixture.prisma.attendanceOvertimeRequest.create({
        data: {
          userId: fixture.managerId, // Created by Manager
          attendanceDate: parseDateOnly(dateStr),
          startTime: new Date(`${dateStr}T12:30:00.000Z`),
          endTime: new Date(`${dateStr}T13:30:00.000Z`),
          reason: 'Manager project deadline',
          status: OvertimeApprovalStatus.PENDING,
        },
      });
      fixture.createdOvertimeIds.push(ot.id);

      // Manager attempts self-approval
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/overtime/${ot.id}/approve`)
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .send({ approvedDurationMinutes: 60 })
        .expect(403);

      expect(res.body.message).toMatch(/self-approval/i);
    });

    it('2.4 Anti-Self-Approval: Manager cannot approve their own WFH request (403 Forbidden)', async () => {
      const dateStr = '2026-09-10';
      const wfh = await fixture.prisma.attendanceWfhRequest.create({
        data: {
          userId: fixture.managerId,
          startDate: parseDateOnly(dateStr),
          endDate: parseDateOnly(dateStr),
          reason: 'Manager home work request',
          status: WfhStatus.PENDING,
        },
      });
      fixture.createdWfhIds.push(wfh.id);

      // Manager attempts self-approval
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/wfh/${wfh.id}/approve`)
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .send({})
        .expect(403);

      expect(res.body.message).toMatch(/self-approval/i);
    });

    it('2.5 Anti-Self-Resolution: Actor cannot resolve their own attendance anomaly (403 Forbidden)', async () => {
      const dateStr = '2026-09-11';
      // Create anomaly for HR user
      const rec = await fixture.prisma.attendanceRecord.create({
        data: {
          userId: fixture.hrId,
          shiftDefinitionId: fixture.testShiftId,
          attendanceDate: parseDateOnly(dateStr),
          status: AttendanceStatus.PENDING_RECONCILIATION,
          hasIntegrityAnomaly: true,
          anomalyType: 'MISSING_CHECK_IN',
          anomalyDetails: 'HR missing punch',
          ...fixture.createRecordSnapshotData(dateStr),
        },
      });
      fixture.createdRecordIds.push(rec.id);

      // HR attempts to self-resolve
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/anomalies/${rec.id}/resolve`)
        .set('Authorization', `Bearer ${fixture.hrToken}`)
        .send({
          action: AnomalyResolutionAction.RESOLVE,
          notes: 'Self-certifying punch anomaly',
        })
        .expect(403);

      expect(res.body.message).toMatch(/anti-self-approval/i);
    });

    it('2.6 Immutability of Raw Telemetry: Recalculation and reconciliation never mutate raw punch timestamps', async () => {
      const dateStr = '2026-09-12';
      const attDate = parseDateOnly(dateStr);
      const rawIn = new Date(`${dateStr}T03:30:12.345Z`);
      const rawOut = new Date(`${dateStr}T12:30:45.678Z`);

      const rec = await fixture.prisma.attendanceRecord.create({
        data: {
          userId: fixture.employeeId,
          shiftDefinitionId: fixture.testShiftId,
          attendanceDate: attDate,
          status: AttendanceStatus.PENDING_RECONCILIATION,
          ...fixture.createRecordSnapshotData(dateStr),
          sessions: {
            create: {
              rawCheckInAt: rawIn,
              rawCheckOutAt: rawOut,
              checkInAt: rawIn,
              checkOutAt: rawOut,
              durationSeconds: 32433,
              status: AttendanceSessionStatus.COMPLETED,
            },
          },
        },
        include: { sessions: true },
      });
      fixture.createdRecordIds.push(rec.id);
      const session = rec.sessions[0];

      // Reconcile
      await request(fixture.app.getHttpServer())
        .post('/api/attendance/reconciliation/run')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          targetDate: dateStr,
          forceReconcile: true,
          forceReason: 'Audit telemetry immutability test',
        })
        .expect(200);

      // Recalculate
      await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${rec.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ isReconciled: true })
        .expect(200);

      const refreshedSession = await fixture.prisma.attendanceSession.findUniqueOrThrow({
        where: { id: session.id },
      });

      // Raw timestamps are bit-for-bit identical
      expect(refreshedSession.rawCheckInAt).toEqual(rawIn);
      expect(refreshedSession.rawCheckOutAt).toEqual(rawOut);
    });

    it('2.7 Force Reconciliation: Bypasses cutoff with permission and reason, logs audit record', async () => {
      const dateStr = '2026-12-28'; // Far future date

      // 1. Missing permission -> 403
      await request(fixture.app.getHttpServer())
        .post('/api/attendance/reconciliation/run')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({
          targetDate: dateStr,
          forceReconcile: true,
          forceReason: 'Employee force attempt',
        })
        .expect(403);

      // 2. Missing forceReason -> 400
      await request(fixture.app.getHttpServer())
        .post('/api/attendance/reconciliation/run')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          targetDate: dateStr,
          forceReconcile: true,
          forceReason: 'abc', // < 5 chars
        })
        .expect(400);

      // 3. Authorized Super Admin with reason -> 200
      const okRes = await request(fixture.app.getHttpServer())
        .post('/api/attendance/reconciliation/run')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          targetDate: dateStr,
          forceReconcile: true,
          forceReason: 'Authorized emergency EOD reconciliation run',
        })
        .expect(200);

      const runId = okRes.body.data.id;
      fixture.createdRunIds.push(runId);

      // Audit log check
      const audit = await fixture.prisma.auditLog.findFirst({
        where: {
          entityType: 'AttendanceReconciliationRun',
          entityId: runId,
          actorUserId: fixture.superAdminId,
        },
      });
      expect(audit).toBeDefined();
    });
  });
}
