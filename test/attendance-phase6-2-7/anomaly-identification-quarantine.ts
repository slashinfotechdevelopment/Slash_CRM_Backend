import request from 'supertest';
import { AttendanceSessionStatus, AttendanceStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';

import type { Fixture } from './fixture';

export function registerAnomalyIdentificationQuarantine(fixture: Fixture) {
  describe('2. Anomaly Identification & Quarantine', () => {
    it('2.1 Missing check-in quarantines record with MISSING_CHECK_IN anomaly', async () => {
      const dateStr = '2026-08-04';
      const attDate = parseDateOnly(dateStr);

      const rec = await fixture.prisma.attendanceRecord.create({
        data: {
          userId: fixture.employeeId,
          shiftDefinitionId: fixture.testShiftId,
          attendanceDate: attDate,
          status: AttendanceStatus.PENDING_RECONCILIATION,
          ...fixture.createRecordSnapshotData(dateStr),
          // 0 sessions created
        },
      });
      fixture.createdRecordIds.push(rec.id);

      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/reconciliation/run')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ targetDate: dateStr })
        .expect(200);

      expect(res.body.data.totalQuarantined).toBe(1);
      fixture.createdRunIds.push(res.body.data.id);

      const updated = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
        where: { id: rec.id },
      });
      expect(updated.hasIntegrityAnomaly).toBe(true);
      expect(updated.anomalyType).toBe('MISSING_CHECK_IN');
      expect(updated.status).toBe(AttendanceStatus.PENDING_RECONCILIATION);
      expect(updated.anomalyDetectedAt).not.toBeNull();
    });

    it('2.2 Missing check-out quarantines record with MISSING_CHECK_OUT anomaly', async () => {
      const dateStr = '2026-08-05';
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
              rawCheckOutAt: null,
              checkInAt: new Date(`${dateStr}T03:30:00.000Z`),
              checkOutAt: null,
              status: AttendanceSessionStatus.COMPLETED, // marked complete without checkOut timestamp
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

      expect(res.body.data.totalQuarantined).toBe(1);
      fixture.createdRunIds.push(res.body.data.id);

      const updated = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
        where: { id: rec.id },
      });
      expect(updated.hasIntegrityAnomaly).toBe(true);
      expect(updated.anomalyType).toBe('MISSING_CHECK_OUT');
      expect(updated.status).toBe(AttendanceStatus.PENDING_RECONCILIATION);
    });

    it('2.3 Open session past cutoff quarantines record and marks session QUARANTINED', async () => {
      const dateStr = '2026-08-06';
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
              status: AttendanceSessionStatus.ACTIVE,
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

      expect(res.body.data.totalQuarantined).toBe(1);
      fixture.createdRunIds.push(res.body.data.id);

      const updated = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
        where: { id: rec.id },
        include: { sessions: true },
      });
      expect(updated.hasIntegrityAnomaly).toBe(true);
      expect(updated.anomalyType).toBe('OPEN_SESSION');
      expect(updated.sessions[0].status).toBe(AttendanceSessionStatus.QUARANTINED);
    });

    it('2.4 Open break past cutoff quarantines record and auto-ends break to release lock', async () => {
      const dateStr = '2026-08-07';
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
          breaks: {
            create: {
              breakTypeId: 'LUNCH',
              startedAt: new Date(`${dateStr}T06:00:00.000Z`),
              endedAt: null, // Open break!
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

      expect(res.body.data.totalQuarantined).toBe(1);
      fixture.createdRunIds.push(res.body.data.id);

      const updated = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
        where: { id: rec.id },
        include: { breaks: true },
      });
      expect(updated.hasIntegrityAnomaly).toBe(true);
      expect(updated.anomalyType).toBe('OPEN_BREAK');
      expect(updated.breaks[0].endedAt).not.toBeNull();
      expect(updated.breaks[0].paidDurationSeconds).toBe(0);
    });
  });
}
