import request from 'supertest';
import { AttendanceSessionStatus } from '../../src/generated/prisma/enums';
import { getAsiaKolkataDateString, parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';

import type { Fixture } from './fixture';

export function registerRealMysqlConcurrencyLockSerialization(fixture: Fixture) {
  describe('5. Real MySQL Concurrency & Lock Serialization', () => {
    it('5.1 should be strictly idempotent (second recalculation yields identical result and writes zero duplicate audit entries)', async () => {
      const record = await fixture.createTestRecord({ dateStr: '2026-04-22' });
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-22T09:00:00.000Z',
        checkOut: '2026-04-22T17:00:00.000Z',
      });

      // Run 1: updates record and creates audit entry
      const run1 = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({})
        .expect(200);

      expect(run1.body.data.updated).toBe(true);

      const auditCountBefore = await fixture.prisma.auditLog.count({
        where: {
          module: 'ATTENDANCE',
          entityType: 'AttendanceRecord',
          entityId: record.id,
        },
      });

      // Run 2: exact same calculation parameters
      const run2 = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({})
        .expect(200);

      expect(run2.body.data.updated).toBe(false);
      expect(run2.body.data.result.grossWorkingDurationSeconds).toBe(
        run1.body.data.result.grossWorkingDurationSeconds,
      );

      const auditCountAfter = await fixture.prisma.auditLog.count({
        where: {
          module: 'ATTENDANCE',
          entityType: 'AttendanceRecord',
          entityId: record.id,
        },
      });

      // No new audit log must be written for an unchanged recalculation
      expect(auditCountAfter).toBe(auditCountBefore);
    });

    it('5.2 should handle concurrent recalculation vs recalculation safely under Level 3/5/7/8 locks without deadlocks', async () => {
      const record = await fixture.createTestRecord({ dateStr: '2026-04-23' });
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-23T09:00:00.000Z',
        checkOut: '2026-04-23T17:00:00.000Z',
      });

      // Concurrently fire 2 recalculation requests with Level 3/5/7/8 row locks
      const [res1, res2] = await Promise.all([
        request(fixture.app.getHttpServer())
          .post(`/api/attendance/records/${record.id}/recalculate`)
          .set('Authorization', `Bearer ${fixture.superAdminToken}`)
          .send({ isReconciled: true }),
        request(fixture.app.getHttpServer())
          .post(`/api/attendance/records/${record.id}/recalculate`)
          .set('Authorization', `Bearer ${fixture.superAdminToken}`)
          .send({ isReconciled: true }),
      ]);

      expect(res1.status).toBe(200);
      expect(res2.status).toBe(200);
      expect(res1.body.data.result.grossWorkingDurationSeconds).toBe(28800);
      expect(res2.body.data.result.grossWorkingDurationSeconds).toBe(28800);
    });

    it('5.3 should handle concurrent checkout vs recalculation safely without deadlock under monotonic lock acquisition', async () => {
      // 1. Employee checks in to start an active session today
      const todayStr = getAsiaKolkataDateString(new Date());

      // Clean up any existing active session or breaks
      await fixture.prisma.attendanceBreak.deleteMany({ where: { userId: fixture.employeeId, endedAt: null } });
      await fixture.prisma.attendanceSession.deleteMany({ where: { userId: fixture.employeeId, status: AttendanceSessionStatus.ACTIVE } });

      // Assign shift to employee if not assigned
      const shiftAssignment = await fixture.prisma.employeeShiftAssignment.findFirst({
        where: { userId: fixture.employeeId, shiftDefinitionId: fixture.testShiftId },
      });
      if (!shiftAssignment) {
        const empProfile = await fixture.prisma.employeeProfile.findUniqueOrThrow({ where: { userId: fixture.employeeId } });
        await fixture.prisma.employeeShiftAssignment.create({
          data: {
            employeeProfileId: empProfile.id,
            userId: fixture.employeeId,
            shiftDefinitionId: fixture.testShiftId,
            startDate: parseDateOnly(todayStr),
          },
        });
      }

      // Check-in via API
      const checkInRes = await request(fixture.app.getHttpServer())
        .post('/api/attendance/check-in')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({})
        .expect(201);

      const recordId = checkInRes.body.data.record.id;

      // 2. Concurrently fire POST check-out and POST recalculate
      const [checkOutRes, recalcRes] = await Promise.all([
        request(fixture.app.getHttpServer())
          .post('/api/attendance/check-out')
          .set('Authorization', `Bearer ${fixture.employeeToken}`)
          .send({}),
        request(fixture.app.getHttpServer())
          .post(`/api/attendance/records/${recordId}/recalculate`)
          .set('Authorization', `Bearer ${fixture.superAdminToken}`)
          .send({}),
      ]);

      // Both operations must finish without MySQL deadlock (no ER_LOCK_DEADLOCK)
      expect(checkOutRes.status).toBe(200);
      expect(recalcRes.status).toBe(200);

      // Verify final session status is COMPLETED
      const finalSession = await fixture.prisma.attendanceSession.findFirst({
        where: { attendanceRecordId: recordId },
      });
      expect(finalSession?.status).toBe(AttendanceSessionStatus.COMPLETED);
      expect(finalSession?.checkOutAt).not.toBeNull();
    });

    it('5.5 should handle concurrent end-break vs recalculation safely without deadlock under monotonic lock acquisition', async () => {
      // 1. Check in and start break
      const checkInRes = await request(fixture.app.getHttpServer())
        .post('/api/attendance/check-in')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({})
        .expect(201);

      const recordId = checkInRes.body.data.record.id;

      await request(fixture.app.getHttpServer())
        .post('/api/attendance/breaks/start')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({ breakTypeId: 'TEA' })
        .expect(201);

      // 2. Concurrently fire POST breaks/end and POST recalculate
      const [endBreakRes, recalcRes] = await Promise.all([
        request(fixture.app.getHttpServer())
          .post('/api/attendance/breaks/end')
          .set('Authorization', `Bearer ${fixture.employeeToken}`)
          .send({}),
        request(fixture.app.getHttpServer())
          .post(`/api/attendance/records/${recordId}/recalculate`)
          .set('Authorization', `Bearer ${fixture.superAdminToken}`)
          .send({}),
      ]);

      expect(endBreakRes.status).toBe(200);
      expect(recalcRes.status).toBe(200);

      // Clean up: conclude session
      await request(fixture.app.getHttpServer())
        .post('/api/attendance/check-out')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({})
        .expect(200);
    });

    it('5.6 should reject recalculation by non-privileged employee lacking attendance.manage_shifts (403 Forbidden)', async () => {
      const record = await fixture.createTestRecord({ dateStr: '2026-04-24' });
      await fixture.createSession({
        recordId: record.id,
        checkIn: '2026-04-24T09:00:00.000Z',
        checkOut: '2026-04-24T17:00:00.000Z',
      });

      // Employee token (DEVELOPER) does not have attendance.manage_shifts
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/records/${record.id}/recalculate`)
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({})
        .expect(403);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });
  });
}
