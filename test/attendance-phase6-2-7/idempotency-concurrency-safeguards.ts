import request from 'supertest';
import { AttendanceCorrectionStatus, AttendanceSessionStatus, AttendanceStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';

import type { Fixture } from './fixture';

export function registerIdempotencyConcurrencySafeguards(fixture: Fixture) {
  describe('3. Idempotency & Concurrency Safeguards', () => {
    it('3.1 Duplicate reconciliation re-run is fully idempotent', async () => {
      const dateStr = '2026-08-01'; // already reconciled in 1.1

      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/reconciliation/run')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ targetDate: dateStr })
        .expect(200);

      expect(res.body.data.totalReconciled).toBe(1);
      expect(res.body.data.totalErrors).toBe(0);
      fixture.createdRunIds.push(res.body.data.id);

      const record = await fixture.prisma.attendanceRecord.findFirst({
        where: { attendanceDate: parseDateOnly(dateStr), userId: fixture.employeeId },
      });
      expect(record?.status).toBe(AttendanceStatus.PRESENT);
    });

    it('3.2 Concurrent reconciliation runs on same date serialize cleanly without deadlocks', async () => {
      const dateStr = '2026-08-08';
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

      const [res1, res2] = await Promise.all([
        request(fixture.app.getHttpServer())
          .post('/api/attendance/reconciliation/run')
          .set('Authorization', `Bearer ${fixture.superAdminToken}`)
          .send({ targetDate: dateStr }),
        request(fixture.app.getHttpServer())
          .post('/api/attendance/reconciliation/run')
          .set('Authorization', `Bearer ${fixture.superAdminToken}`)
          .send({ targetDate: dateStr }),
      ]);

      expect(res1.status).toBe(200);
      expect(res2.status).toBe(200);
      if (res1.body.data?.id) fixture.createdRunIds.push(res1.body.data.id);
      if (res2.body.data?.id) fixture.createdRunIds.push(res2.body.data.id);

      const updated = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
        where: { id: rec.id },
      });
      expect(updated.status).toBe(AttendanceStatus.PRESENT);
      expect(updated.hasIntegrityAnomaly).toBe(false);
    });

    it('3.3 Reconciliation versus correction approval serialize safely under Level 3 locks', async () => {
      const dateStr = '2026-08-09';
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
              rawCheckOutAt: new Date(`${dateStr}T10:30:00.000Z`), // 7h (HALF_DAY)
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

      // Create a pending correction request
      const corr = await fixture.prisma.attendanceCorrectionRequest.create({
        data: {
          attendanceRecordId: rec.id,
          attendanceSessionId: rec.sessions[0].id,
          userId: fixture.employeeId,
          requestedCheckOutAt: new Date(`${dateStr}T12:30:00.000Z`), // 9h
          reason: 'Forgot to punch out at scheduled time',
          status: AttendanceCorrectionStatus.PENDING,
        },
      });

      // Fire reconciliation and correction approval concurrently
      const [reconRes, approvalRes] = await Promise.all([
        request(fixture.app.getHttpServer())
          .post('/api/attendance/reconciliation/run')
          .set('Authorization', `Bearer ${fixture.superAdminToken}`)
          .send({ targetDate: dateStr }),
        request(fixture.app.getHttpServer())
          .post(`/api/attendance/corrections/${corr.id}/approve`)
          .set('Authorization', `Bearer ${fixture.superAdminToken}`)
          .send({ managerNotes: 'Verified with security log' }),
      ]);

      expect(reconRes.status).toBe(200);
      expect(approvalRes.status).toBe(200);
      if (reconRes.body.data?.id) fixture.createdRunIds.push(reconRes.body.data.id);

      const finalRec = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
        where: { id: rec.id },
      });
      // Since correction approved 9h work, final status is PRESENT
      expect(finalRec.status).toBe(AttendanceStatus.PRESENT);
      expect(finalRec.hasIntegrityAnomaly).toBe(false);
    });

    it('3.4 Reconciliation versus checkout concurrency serializes safely under Level 3 locks', async () => {
      const dateStr = '2026-08-10';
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
              status: AttendanceSessionStatus.ACTIVE,
            },
          },
        },
      });
      fixture.createdRecordIds.push(rec.id);

      // Concurrent reconciliation (with force) and checkout
      const [reconRes, checkoutRes] = await Promise.all([
        request(fixture.app.getHttpServer())
          .post('/api/attendance/reconciliation/run')
          .set('Authorization', `Bearer ${fixture.superAdminToken}`)
          .send({
            targetDate: dateStr,
            forceReconcile: true,
            forceReason: 'Concurrent test emergency reconciliation override',
          }),
        request(fixture.app.getHttpServer())
          .post('/api/attendance/check-out')
          .set('Authorization', `Bearer ${fixture.employeeToken}`)
          .send({ notes: 'Punch out at day end' }),
      ]);

      // Either checkout completes first (200) and reconciliation reconciles it,
      // or reconciliation quarantines first (200) and checkout receives 400 (session no longer active).
      // Both outcomes are correct and demonstrate ACID lock serialization without crashing.
      expect([200, 400]).toContain(checkoutRes.status);
      expect(reconRes.status).toBe(200);
      if (reconRes.body.data?.id) fixture.createdRunIds.push(reconRes.body.data.id);
    });
  });
}
