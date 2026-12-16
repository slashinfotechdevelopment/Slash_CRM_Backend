import request from 'supertest';
import { WfhStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';

import type { Fixture } from './fixture';

export function registerWfhRequestLifecycle(fixture: Fixture) {
  describe('2. WFH Request Lifecycle', () => {
    let testWfhId: string;

    it('2.1 should create a valid WFH request for a date range (201 Created)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/wfh')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({
          startDate: '2026-05-10',
          endDate: '2026-05-12',
          reason: 'Remote client deliverables support',
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.status).toBe(WfhStatus.PENDING);

      testWfhId = res.body.data.id;
      fixture.createdWfhIds.push(testWfhId);

      // Verify audit log creation
      const audit = await fixture.prisma.auditLog.findFirst({
        where: {
          entityType: 'AttendanceWfhRequest',
          entityId: testWfhId,
          action: 'CREATE',
        },
      });
      expect(audit).toBeDefined();
    });

    it('2.2 should reject WFH request where startDate is after endDate (400 Bad Request)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/wfh')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({
          startDate: '2026-05-15',
          endDate: '2026-05-14', // Invalid order
          reason: 'Invalid date range test',
        })
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('startDate must be on or before endDate');
    });

    it('2.3 should reject conflicting / overlapping WFH request for the same employee (409 Conflict)', async () => {
      // Overlaps with 2026-05-10 to 2026-05-12
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/wfh')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({
          startDate: '2026-05-11',
          endDate: '2026-05-13',
          reason: 'Overlapping WFH request',
        })
        .expect(409);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('overlapping');
    });

    it('2.4 should allow employee to list their own WFH requests without approval permissions (200 OK)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/attendance/wfh/my-requests')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.items)).toBe(true);
      const found = res.body.data.items.find((item: any) => item.id === testWfhId);
      expect(found).toBeDefined();
    });

    it('2.5 should forbid standard employee from viewing manager scoped WFH requests (403 Forbidden)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/attendance/wfh')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .expect(403);

      expect(res.body.success).toBe(false);
    });

    it('2.6 should allow manager to view scoped WFH requests within their data scope (200 OK)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/attendance/wfh')
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.items)).toBe(true);
      const found = res.body.data.items.find((item: any) => item.id === testWfhId);
      expect(found).toBeDefined();
    });

    it('2.6b should prevent manager from viewing WFH requests outside their authorized department data scope', async () => {
      const otherWfh = await request(fixture.app.getHttpServer())
        .post('/api/attendance/wfh')
        .set('Authorization', `Bearer ${fixture.otherEmployeeToken}`)
        .send({
          startDate: '2026-05-25',
          endDate: '2026-05-26',
          reason: 'Other employee remote work',
        })
        .expect(201);
      fixture.createdWfhIds.push(otherWfh.body.data.id);

      // Direct filter by foreign userId returns 403 Forbidden
      const resFilter = await request(fixture.app.getHttpServer())
        .get(`/api/attendance/wfh?userId=${fixture.otherEmployeeId}`)
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .expect(403);
      expect(resFilter.body.message).toContain('not within your department');

      // Unfiltered list does NOT include foreign department request
      const resList = await request(fixture.app.getHttpServer())
        .get('/api/attendance/wfh')
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .expect(200);
      const found = resList.body.data.items.find((item: any) => item.id === otherWfh.body.data.id);
      expect(found).toBeUndefined();
    });

    it('2.7 should prevent self-approval of WFH requests (403 Forbidden)', async () => {
      const pmWfh = await request(fixture.app.getHttpServer())
        .post('/api/attendance/wfh')
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .send({
          startDate: '2026-05-20',
          endDate: '2026-05-20',
          reason: 'PM WFH self-request',
        })
        .expect(201);

      fixture.createdWfhIds.push(pmWfh.body.data.id);

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/wfh/${pmWfh.body.data.id}/approve`)
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .send({})
        .expect(403);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Self-approval of WFH requests is strictly prohibited');
    });

    it('2.8 should approve WFH request and strictly NOT automatically create attendance sessions or mark present (200 OK)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/wfh/${testWfhId}/approve`)
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .send({})
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe(WfhStatus.APPROVED);

      // Verify that NO attendance record or session was automatically created for this date
      const record = await fixture.prisma.attendanceRecord.findUnique({
        where: {
          unique_user_daily_attendance: {
            userId: fixture.employeeId,
            attendanceDate: parseDateOnly('2026-05-10'),
          },
        },
      });
      expect(record).toBeNull();
    });

    it('2.9 should reject a WFH request with manager reason (200 OK)', async () => {
      const newWfh = await request(fixture.app.getHttpServer())
        .post('/api/attendance/wfh')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({
          startDate: '2026-05-25',
          endDate: '2026-05-26',
          reason: 'To be rejected',
        })
        .expect(201);

      fixture.createdWfhIds.push(newWfh.body.data.id);

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/wfh/${newWfh.body.data.id}/reject`)
        .set('Authorization', `Bearer ${fixture.managerToken}`)
        .send({ managerNotes: 'Client onsite requirement' })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe(WfhStatus.REJECTED);
    });

    it('2.10 should allow employee to cancel their own pending WFH request (200 OK)', async () => {
      const pendingWfh = await request(fixture.app.getHttpServer())
        .post('/api/attendance/wfh')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({
          startDate: '2026-05-28',
          endDate: '2026-05-29',
          reason: 'To be cancelled by employee',
        })
        .expect(201);

      fixture.createdWfhIds.push(pendingWfh.body.data.id);

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/attendance/wfh/${pendingWfh.body.data.id}/cancel`)
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({})
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe(WfhStatus.CANCELLED);
    });
  });
}
