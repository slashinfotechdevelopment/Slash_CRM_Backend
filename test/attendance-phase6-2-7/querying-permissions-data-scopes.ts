import request from 'supertest';
import { AttendanceStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';

import type { Fixture } from './fixture';

export function registerQueryingPermissionsDataScopes(fixture: Fixture) {
  describe('4. Querying, Permissions & Data Scopes', () => {
    it('4.1 Listing reconciliation runs succeeds for HR/Admin but denies unauthorized employee with 403', async () => {
      const adminRes = await request(fixture.app.getHttpServer())
        .get('/api/attendance/reconciliation/runs')
        .set('Authorization', `Bearer ${fixture.hrToken}`)
        .expect(200);

      expect(adminRes.body.success).toBe(true);
      expect(Array.isArray(adminRes.body.data.items)).toBe(true);

      const empRes = await request(fixture.app.getHttpServer())
        .get('/api/attendance/reconciliation/runs')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .expect(403);

      expect(empRes.body.message).toMatch(/Insufficient permissions|Forbidden/i);
    });

    it('4.2 Viewing run details returns complete record summary or 404', async () => {
      if (fixture.createdRunIds.length === 0) return;
      const validRunId = fixture.createdRunIds[0];

      const res = await request(fixture.app.getHttpServer())
        .get(`/api/attendance/reconciliation/runs/${validRunId}`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(200);

      expect(res.body.data.id).toBe(validRunId);
      expect(Array.isArray(res.body.data.records)).toBe(true);

      await request(fixture.app.getHttpServer())
        .get('/api/attendance/reconciliation/runs/non_existent_run')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(404);
    });

    it('4.3 Viewing reconciliation status for employee/date allows own access but rejects other employees', async () => {
      // Employee viewing own status
      const ownRes = await request(fixture.app.getHttpServer())
        .get(`/api/attendance/reconciliation/status?userId=${fixture.employeeId}&date=2026-08-01`)
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .expect(200);

      expect(ownRes.body.data.userId).toBe(fixture.employeeId);
      expect(ownRes.body.data.isReconciled).toBe(true);

      // Employee attempting to view other employee's status without supervisor permission -> 403
      const forbiddenRes = await request(fixture.app.getHttpServer())
        .get(`/api/attendance/reconciliation/status?userId=${fixture.otherEmployeeId}&date=2026-08-01`)
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .expect(403);

      expect(forbiddenRes.body.message).toMatch(/denied/i);
    });

    it('4.4 Listing quarantined anomalies enforces manager department data scope', async () => {
      // Create quarantined anomaly for other employee in SALES dept
      const dateStr = '2026-08-15';
      const salesRec = await fixture.prisma.attendanceRecord.create({
        data: {
          userId: fixture.otherEmployeeId,
          shiftDefinitionId: fixture.testShiftId,
          attendanceDate: parseDateOnly(dateStr),
          status: AttendanceStatus.PENDING_RECONCILIATION,
          hasIntegrityAnomaly: true,
          anomalyType: 'MISSING_CHECK_IN',
          anomalyDetails: 'Sales employee missing check-in',
          ...fixture.createRecordSnapshotData(dateStr),
        },
      });
      fixture.createdRecordIds.push(salesRec.id);

      // Manager (in DEVELOPMENT dept) queries anomalies
      const pmRes = await request(fixture.app.getHttpServer())
        .get('/api/attendance/anomalies')
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .expect(200);

      const items = pmRes.body.data.items;
      // PM should NOT see the sales employee's record
      const hasSalesAnomaly = items.some((item: any) => item.userId === fixture.otherEmployeeId);
      expect(hasSalesAnomaly).toBe(false);

      // Super Admin (ALL scope) CAN see both
      const saRes = await request(fixture.app.getHttpServer())
        .get('/api/attendance/anomalies')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(200);

      const saHasSales = saRes.body.data.items.some((item: any) => item.userId === fixture.otherEmployeeId);
      expect(saHasSales).toBe(true);
    });

    it('4.5 Viewing individual anomaly details respects supervisor scope', async () => {
      const salesRecId = fixture.createdRecordIds[fixture.createdRecordIds.length - 1];

      // PM attempting to view sales employee's anomaly -> 403 Forbidden
      await request(fixture.app.getHttpServer())
        .get(`/api/attendance/anomalies/${salesRecId}`)
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .expect(403);

      // Super Admin viewing same anomaly -> 200 OK
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/attendance/anomalies/${salesRecId}`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(200);

      expect(res.body.data.id).toBe(salesRecId);
      expect(res.body.data.hasIntegrityAnomaly).toBe(true);
    });
  });
}
