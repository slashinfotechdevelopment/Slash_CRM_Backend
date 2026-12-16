import request from 'supertest';
import { AttendanceSessionStatus, AttendanceStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';

import type { Fixture } from './fixture';

export function registerEodReconciliationCoreCutoffEnforcement(fixture: Fixture) {
  describe('1. EOD Reconciliation Core & Cutoff Enforcement', () => {
    it('1.1 Normal completed attendance reconciliation marks record PRESENT after cutoff', async () => {
      const dateStr = '2026-08-01';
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
              rawCheckInAt: new Date(`${dateStr}T03:30:00.000Z`), // 09:00 IST
              rawCheckOutAt: new Date(`${dateStr}T12:30:00.000Z`), // 18:00 IST (9h gross)
              checkInAt: new Date(`${dateStr}T03:30:00.000Z`),
              checkOutAt: new Date(`${dateStr}T12:30:00.000Z`),
              durationSeconds: 32400,
              status: AttendanceSessionStatus.COMPLETED,
            },
          },
        },
      });
      fixture.createdRecordIds.push(rec.id);

      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/reconciliation/run')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ targetDate: dateStr })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('COMPLETED');
      expect(res.body.data.totalReconciled).toBe(1);
      expect(res.body.data.totalQuarantined).toBe(0);
      fixture.createdRunIds.push(res.body.data.id);

      // Verify updated record in DB
      const updated = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
        where: { id: rec.id },
      });
      expect(updated.status).toBe(AttendanceStatus.PRESENT);
      expect(updated.reconciledAt).not.toBeNull();
      expect(updated.hasIntegrityAnomaly).toBe(false);
      expect(updated.reconciliationRunId).toBe(res.body.data.id);
    });

    it('1.2 Before-cutoff trigger rejection throws 400 Bad Request when grace period has not elapsed', async () => {
      const dateStr = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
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
              status: AttendanceSessionStatus.COMPLETED,
            },
          },
        },
      });
      fixture.createdRecordIds.push(rec.id);

      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/reconciliation/run')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ targetDate: dateStr, forceReconcile: false })
        .expect(400);

      expect(res.body.message).toMatch(/cutoff/i);
    });

    it('1.3 Overnight shift reconciliation accurately computes cross-midnight intervals', async () => {
      const dateStr = '2026-08-02';
      const attDate = parseDateOnly(dateStr);

      const rec = await fixture.prisma.attendanceRecord.create({
        data: {
          userId: fixture.employeeId,
          shiftDefinitionId: fixture.overnightShiftId,
          attendanceDate: attDate,
          status: AttendanceStatus.PENDING_RECONCILIATION,
          ...fixture.createOvernightSnapshotData(dateStr),
          sessions: {
            create: {
              rawCheckInAt: new Date(`${dateStr}T14:30:00.000Z`), // 20:00 IST
              rawCheckOutAt: new Date(`2026-08-03T02:30:00.000Z`), // 08:00 IST next day (12h gross)
              checkInAt: new Date(`${dateStr}T14:30:00.000Z`),
              checkOutAt: new Date(`2026-08-03T02:30:00.000Z`),
              durationSeconds: 43200,
              status: AttendanceSessionStatus.COMPLETED,
            },
          },
        },
      });
      fixture.createdRecordIds.push(rec.id);

      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/reconciliation/run')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ targetDate: dateStr })
        .expect(200);

      expect(res.body.data.totalReconciled).toBe(1);
      fixture.createdRunIds.push(res.body.data.id);

      const updated = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
        where: { id: rec.id },
      });
      expect(updated.status).toBe(AttendanceStatus.PRESENT);
      expect(updated.netWorkingDurationSeconds).toBe(43200);
      expect(updated.hasIntegrityAnomaly).toBe(false);
    });

    it('1.4 Historical snapshot usage evaluates status from immutable snapshot, not current shift table', async () => {
      const dateStr = '2026-08-03';
      const attDate = parseDateOnly(dateStr);

      // Create record with custom 5-hour snapshot (18000s)
      const customSnapshots = {
        ...fixture.createRecordSnapshotData(dateStr),
        halfDayThresholdSecondsSnapshot: 9000,
        fullDayThresholdSecondsSnapshot: 18000,
      };

      const rec = await fixture.prisma.attendanceRecord.create({
        data: {
          userId: fixture.employeeId,
          shiftDefinitionId: fixture.testShiftId,
          attendanceDate: attDate,
          status: AttendanceStatus.PENDING_RECONCILIATION,
          ...customSnapshots,
          sessions: {
            create: {
              rawCheckInAt: new Date(`${dateStr}T03:30:00.000Z`),
              rawCheckOutAt: new Date(`${dateStr}T09:00:00.000Z`), // 5.5 hours = 19800s
              checkInAt: new Date(`${dateStr}T03:30:00.000Z`),
              checkOutAt: new Date(`${dateStr}T09:00:00.000Z`),
              durationSeconds: 19800,
              status: AttendanceSessionStatus.COMPLETED,
            },
          },
        },
      });
      fixture.createdRecordIds.push(rec.id);

      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/reconciliation/run')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ targetDate: dateStr })
        .expect(200);

      expect(res.body.data.totalReconciled).toBe(1);
      fixture.createdRunIds.push(res.body.data.id);

      const updated = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
        where: { id: rec.id },
      });
      // 19800 >= 18000 (snapshot threshold) -> PRESENT (even though normal shift threshold is 28800s)
      expect(updated.status).toBe(AttendanceStatus.PRESENT);
      expect(updated.netWorkingDurationSeconds).toBe(19800);
    });
  });
}
