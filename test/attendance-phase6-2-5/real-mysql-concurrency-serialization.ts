import request from 'supertest';
import { OvertimeApprovalStatus, WfhStatus } from '../../src/generated/prisma/enums';
import { parseDateOnly } from '../../src/modules/attendance/utils/attendance-calendar.util';

import type { Fixture } from './fixture';

export function registerRealMysqlConcurrencySerialization(fixture: Fixture) {
  describe('3. Real MySQL Concurrency & Serialization', () => {
    it('3.1 should handle concurrent overtime approvals cleanly without deadlock (exactly one succeeds)', async () => {
      const ot = await request(fixture.app.getHttpServer())
        .post('/api/attendance/overtime')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({
          attendanceDate: '2026-05-30',
          startTime: '2026-05-30T18:00:00.000Z',
          endTime: '2026-05-30T20:00:00.000Z',
          reason: 'Concurrent approval test',
        })
        .expect(201);

      const otId = ot.body.data.id;
      fixture.createdOvertimeIds.push(otId);

      // Concurrently fire two approvals (Super Admin and Manager)
      const [res1, res2] = await Promise.all([
        request(fixture.app.getHttpServer())
          .post(`/api/attendance/overtime/${otId}/approve`)
          .set('Authorization', `Bearer ${fixture.superAdminToken}`)
          .send({}),
        request(fixture.app.getHttpServer())
          .post(`/api/attendance/overtime/${otId}/approve`)
          .set('Authorization', `Bearer ${fixture.managerToken}`)
          .send({}),
      ]);

      const statuses = [res1.status, res2.status].sort();
      // Exactly one must succeed with 200 OK, the other must be rejected with 400 Bad Request (no longer pending)
      expect(statuses).toEqual([200, 400]);

      const finalState = await fixture.prisma.attendanceOvertimeRequest.findUnique({
        where: { id: otId },
      });
      expect(finalState?.status).toBe(OvertimeApprovalStatus.APPROVED);
    });

    it('3.2 should handle concurrent WFH approval and rejection cleanly without conflicting states', async () => {
      const wfh = await request(fixture.app.getHttpServer())
        .post('/api/attendance/wfh')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({
          startDate: '2026-06-01',
          endDate: '2026-06-02',
          reason: 'Concurrent WFH review race test',
        })
        .expect(201);

      const wfhId = wfh.body.data.id;
      fixture.createdWfhIds.push(wfhId);

      // Concurrently fire approve and reject
      const [resApprove, resReject] = await Promise.all([
        request(fixture.app.getHttpServer())
          .post(`/api/attendance/wfh/${wfhId}/approve`)
          .set('Authorization', `Bearer ${fixture.superAdminToken}`)
          .send({}),
        request(fixture.app.getHttpServer())
          .post(`/api/attendance/wfh/${wfhId}/reject`)
          .set('Authorization', `Bearer ${fixture.managerToken}`)
          .send({}),
      ]);

      const statuses = [resApprove.status, resReject.status].sort();
      // Exactly one succeeds (200), the other gets 400 Bad Request
      expect(statuses).toEqual([200, 400]);

      const finalState = await fixture.prisma.attendanceWfhRequest.findUnique({
        where: { id: wfhId },
      });
      expect([WfhStatus.APPROVED, WfhStatus.REJECTED]).toContain(finalState?.status);
    });

    it('3.3 should handle simultaneous overtime request creation that together exceed the 240m daily limit (exactly one succeeds under Level 1 lock)', async () => {
      await fixture.prisma.attendanceOvertimeRequest.deleteMany({
        where: { attendanceDate: parseDateOnly('2026-06-05') },
      });

      // Employee attempts two simultaneous requests for the same date (2026-06-05):
      // Request A: 18:00 - 20:30 (150 minutes)
      // Request B: 21:00 - 23:00 (120 minutes)
      // Individually: 150m <= 240m and 120m <= 240m.
      // Combined: 150 + 120 = 270m > 240m.
      // Under Level 1 lock on EmployeeProfile, the requests serialize:
      // Exactly one succeeds (201 Created), and the other fails with 400 Bad Request (exceeds daily ceiling)!
      const [resA, resB] = await Promise.all([
        request(fixture.app.getHttpServer())
          .post('/api/attendance/overtime')
          .set('Authorization', `Bearer ${fixture.employeeToken}`)
          .send({
            attendanceDate: '2026-06-05',
            startTime: '2026-06-05T18:00:00.000Z',
            endTime: '2026-06-05T20:30:00.000Z', // 150m
            reason: 'Simultaneous request A',
          }),
        request(fixture.app.getHttpServer())
          .post('/api/attendance/overtime')
          .set('Authorization', `Bearer ${fixture.employeeToken}`)
          .send({
            attendanceDate: '2026-06-05',
            startTime: '2026-06-05T21:00:00.000Z',
            endTime: '2026-06-05T23:00:00.000Z', // 120m
            reason: 'Simultaneous request B',
          }),
      ]);

      const statuses = [resA.status, resB.status].sort();
      expect(statuses).toEqual([201, 400]);

      const successRes = resA.status === 201 ? resA : resB;
      const failRes = resA.status === 400 ? resA : resB;

      fixture.createdOvertimeIds.push(successRes.body.data.id);
      expect(failRes.body.message).toContain('exceeds the daily limit of 240 minutes');

      // Verify total in database is within the 240m ceiling (only 1 row inserted)
      const createdRequests = await fixture.prisma.attendanceOvertimeRequest.findMany({
        where: { userId: fixture.employeeId, attendanceDate: parseDateOnly('2026-06-05') },
      });
      expect(createdRequests.length).toBe(1);
    });
  });
}
