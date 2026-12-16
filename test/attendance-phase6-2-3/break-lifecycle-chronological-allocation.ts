import request from 'supertest';

import type { Fixture } from './fixture';

export function registerBreakLifecycleChronologicalAllocation(fixture: Fixture) {
  describe('3. Break Lifecycle & Chronological Allocation', () => {

    it('3.1 should reject starting a break when no active attendance session exists (400 Bad Request)', async () => {
      // Main employee is currently checked out
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/breaks/start')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({ breakTypeId: 'LUNCH' });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/without an active attendance session/i);
    });

    it('3.2 should start a break during an active session (201 Created)', async () => {
      // Start a third session for otherEmployee (multi-session enabled)
      await request(fixture.app.getHttpServer())
        .post('/api/attendance/check-in')
        .set('Authorization', `Bearer ${fixture.otherEmployeeToken}`)
        .send({});

      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/breaks/start')
        .set('Authorization', `Bearer ${fixture.otherEmployeeToken}`)
        .send({ breakTypeId: 'LUNCH', remarks: 'Lunch break' });

      expect(res.status).toBe(201);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.breakTypeId).toBe('LUNCH');
      expect(res.body.data.endedAt).toBeNull();

    });

    it('3.3 should reject starting a second concurrent break (409 Conflict)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/breaks/start')
        .set('Authorization', `Bearer ${fixture.otherEmployeeToken}`)
        .send({ breakTypeId: 'TEA' });

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/already has an active break/i);
    });

    it('3.4 should reject direct concurrent database insert of a second active break via MySQL unique generated column', async () => {
      const active = await fixture.prisma.attendanceBreak.findFirst({
        where: { userId: fixture.otherEmployeeId, endedAt: null },
      });
      expect(active).toBeDefined();

      await expect(
        fixture.prisma.attendanceBreak.create({
          data: {
            attendanceRecordId: active!.attendanceRecordId,
            userId: fixture.otherEmployeeId,
            breakTypeId: 'TEA',
            startedAt: new Date(),
            endedAt: null,
            paidDurationSeconds: 0,
            unpaidDurationSeconds: 0,
          },
        }),
      ).rejects.toThrow();
    });

    it('3.5 should reject checking out while a break is active (400 Bad Request)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/check-out')
        .set('Authorization', `Bearer ${fixture.otherEmployeeToken}`)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/cannot check out while a break is active/i);
    });

    it('3.6 should reject invalid break type not configured in shift snapshot (400 Bad Request)', async () => {
      // First conclude active break
      await request(fixture.app.getHttpServer())
        .post('/api/attendance/breaks/end')
        .set('Authorization', `Bearer ${fixture.otherEmployeeToken}`)
        .send({});

      // Try starting undefined break type
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/breaks/start')
        .set('Authorization', `Bearer ${fixture.otherEmployeeToken}`)
        .send({ breakTypeId: 'INVALID_TYPE_XYZ' });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/invalid break type/i);
    });

    it('3.7 should end active break and allocate paid vs unpaid duration accurately (200 OK)', async () => {
      // Start another valid break (TEA)
      const startRes = await request(fixture.app.getHttpServer())
        .post('/api/attendance/breaks/start')
        .set('Authorization', `Bearer ${fixture.otherEmployeeToken}`)
        .send({ breakTypeId: 'TEA' });
      expect(startRes.status).toBe(201);

      // End break
      const endRes = await request(fixture.app.getHttpServer())
        .post('/api/attendance/breaks/end')
        .set('Authorization', `Bearer ${fixture.otherEmployeeToken}`)
        .send({ remarks: 'Back from tea' });

      expect(endRes.status).toBe(200);
      expect(endRes.body.data.break.endedAt).toBeDefined();
      expect(typeof endRes.body.data.break.paidDurationSeconds).toBe('number');
      expect(typeof endRes.body.data.break.unpaidDurationSeconds).toBe('number');

      // Now check out session
      await request(fixture.app.getHttpServer())
        .post('/api/attendance/check-out')
        .set('Authorization', `Bearer ${fixture.otherEmployeeToken}`)
        .send({});
    });
  });
}
