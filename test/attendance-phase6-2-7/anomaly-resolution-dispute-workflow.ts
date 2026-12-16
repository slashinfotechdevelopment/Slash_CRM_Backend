import request from 'supertest';
import { AttendanceSessionStatus, AttendanceStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';
import { AnomalyResolutionAction } from '../../src/modules/attendance/dto/resolve-anomaly.dto';

import type { Fixture } from './fixture';

export function registerAnomalyResolutionDisputeWorkflow(fixture: Fixture) {
  describe('5. Anomaly Resolution & Dispute Workflow', () => {
    it('5.1 Authorized anomaly resolution clears anomaly flags and logs audit trail', async () => {
      const dateStr = '2026-08-16';
      const attDate = parseDateOnly(dateStr);

      const rec = await fixture.prisma.attendanceRecord.create({
        data: {
          userId: fixture.employeeId,
          shiftDefinitionId: fixture.testShiftId,
          attendanceDate: attDate,
          status: AttendanceStatus.PENDING_RECONCILIATION,
          hasIntegrityAnomaly: true,
          anomalyType: 'OVERLAPPING_SESSIONS',
          anomalyDetails: 'Detected session collision',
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

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/anomalies/${rec.id}/resolve`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          action: AnomalyResolutionAction.RESOLVE,
          notes: 'Supervisor verified physical register and resolved discrepancy',
          recalculate: true,
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.hasIntegrityAnomaly).toBe(false);
      expect(res.body.data.anomalyResolvedAt).not.toBeNull();
      expect(res.body.data.anomalyResolvedByUserId).toBe(fixture.superAdminId);
      expect(res.body.data.anomalyResolutionNotes).toContain('physical register');

      // Verify recalculated status in DB
      const updated = await fixture.prisma.attendanceRecord.findUniqueOrThrow({
        where: { id: rec.id },
      });
      expect(updated.hasIntegrityAnomaly).toBe(false);
      expect(updated.status).toBe(AttendanceStatus.PRESENT);
    });

    it('5.2 Authorized anomaly dismissal marks record ABSENT and clears anomaly flags', async () => {
      const dateStr = '2026-08-17';
      const attDate = parseDateOnly(dateStr);

      const rec = await fixture.prisma.attendanceRecord.create({
        data: {
          userId: fixture.employeeId,
          shiftDefinitionId: fixture.testShiftId,
          attendanceDate: attDate,
          status: AttendanceStatus.PENDING_RECONCILIATION,
          hasIntegrityAnomaly: true,
          anomalyType: 'MISSING_CHECK_IN',
          anomalyDetails: 'Unverified absence',
          ...fixture.createRecordSnapshotData(dateStr),
        },
      });
      fixture.createdRecordIds.push(rec.id);

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/anomalies/${rec.id}/resolve`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          action: AnomalyResolutionAction.DISMISS,
          notes: 'Confirmed unauthorized absence with department manager',
        })
        .expect(200);

      expect(res.body.data.hasIntegrityAnomaly).toBe(false);
      expect(res.body.data.status).toBe(AttendanceStatus.ABSENT);
    });

    it('5.3 Unauthorized anomaly resolution is rejected with 403 Forbidden', async () => {
      const recId = fixture.createdRecordIds[0];

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/anomalies/${recId}/resolve`)
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({
          action: AnomalyResolutionAction.RESOLVE,
          notes: 'Employee self-resolving anomaly',
        })
        .expect(403);

      expect(res.body.message).toMatch(/Insufficient permissions|Forbidden/i);
    });

    it('5.4 Anti-self-resolution prevents manager from resolving their own attendance anomaly', async () => {
      const dateStr = '2026-08-18';
      const attDate = parseDateOnly(dateStr);

      // Create anomaly for HR manager themselves
      const rec = await fixture.prisma.attendanceRecord.create({
        data: {
          userId: fixture.hrId,
          shiftDefinitionId: fixture.testShiftId,
          attendanceDate: attDate,
          status: AttendanceStatus.PENDING_RECONCILIATION,
          hasIntegrityAnomaly: true,
          anomalyType: 'OPEN_SESSION',
          anomalyDetails: 'HR self session',
          ...fixture.createRecordSnapshotData(dateStr),
        },
      });
      fixture.createdRecordIds.push(rec.id);

      // HR manager attempting to resolve their own anomaly -> 403 Anti-Self-Resolution violation
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/anomalies/${rec.id}/resolve`)
        .set('Authorization', `Bearer ${fixture.hrToken}`)
        .send({
          action: AnomalyResolutionAction.RESOLVE,
          notes: 'Self-certifying punch discrepancy',
        })
        .expect(403);

      expect(res.body.message).toMatch(/Anti-self-approval violation/i);
    });

    it('5.5 Mandatory resolution notes validation rejects missing or short notes (<5 chars)', async () => {
      const recId = fixture.createdRecordIds[fixture.createdRecordIds.length - 1];

      await request(fixture.app.getHttpServer())
        .post(`/api/attendance/anomalies/${recId}/resolve`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          action: AnomalyResolutionAction.RESOLVE,
          notes: 'abc', // < 5 chars
        })
        .expect(400);
    });
  });
}
