import request from 'supertest';
import { TaskStatus, TaskTimerStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerTimeCalculationsDailySplitsAcrossAsiaKolkata(fixture: Fixture) {
  describe('8. Time Calculations & Daily Splits across Asia/Kolkata Midnight', () => {
    beforeEach(async () => {
      // Create fresh active session and token for emp1 since previous session was logged out in Scenario 7
      const freshSession = await fixture.prisma.userSession.create({
        data: {
          userId: fixture.emp1DeptAId,
          refreshTokenHash: 'hash_fresh_emp1_' + Date.now(),
          status: 'ACTIVE',
          expiresAt: new Date(Date.now() + 86400000),
        },
      });
      fixture.emp1DeptAToken = await fixture.jwtService.signAsync(
        {
          sub: fixture.emp1DeptAId,
          email: 'emp1@testtimer.com',
          userCode: 'EMP1_A',
          userType: 'EMPLOYEE',
          roles: ['DEVELOPER'],
          sessionId: freshSession.id,
        },
        { expiresIn: '1h' },
      );
    });
    it('Scenario 13: Overnight work is calculated and split correctly at IST midnight (18:30 UTC)', async () => {
      // Seed a closed overnight entry for Task A:
      // Started at 18:00 UTC (23:30 IST on 2026-11-04)
      // Ended at 20:00 UTC (01:30 IST on 2026-11-05)
      // Total 7200 seconds (2 hours)
      const overnightStart = new Date('2026-11-04T18:00:00.000Z');
      const overnightEnd = new Date('2026-11-04T20:00:00.000Z');

      await fixture.prisma.taskTimeEntry.create({
        data: {
          taskId: fixture.taskAId,
          userId: fixture.emp1DeptAId,
          workDate: new Date('2026-11-04T00:00:00.000Z'),
          startedAt: overnightStart,
          endedAt: overnightEnd,
          durationSeconds: 7200,
          status: TaskTimerStatus.COMPLETED,
        },
      });

      const res = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${fixture.taskAId}/time-summary`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      const summary = res.body.data;
      expect(summary.totalWorkingSeconds).toBeGreaterThanOrEqual(7200);

      // Verify daily breakdown has 2026-11-04 and 2026-11-05 segments
      const d1 = summary.dailyBreakdown.find((d: any) => d.date === '2026-11-04');
      const d2 = summary.dailyBreakdown.find((d: any) => d.date === '2026-11-05');

      expect(d1).toBeDefined();
      expect(d1.workingSeconds).toBeGreaterThanOrEqual(1800); // 30 min before midnight
      expect(d2).toBeDefined();
      expect(d2.workingSeconds).toBeGreaterThanOrEqual(5400); // 90 min after midnight
    });

    it('GET /api/tasks/my-time-summary aggregates personal time summary across tasks', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/my-time-summary')
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.userId).toBe(fixture.emp1DeptAId);
      expect(res.body.data.totalWorkingSeconds).toBeGreaterThan(0);
      expect(Array.isArray(res.body.data.dailyBreakdown)).toBe(true);
      expect(Array.isArray(res.body.data.taskBreakdown)).toBe(true);
    });

    it('Scenario 14: Stop timer explicitly ends session without marking task COMPLETED', async () => {
      // 1. Play task A
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskAId}/timer/play`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({});

      // 2. Stop task A
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskAId}/timer/stop`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ finalComment: 'Day finished' })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.message).toContain('Timer stopped successfully');

      // Verify task status is STILL IN_PROGRESS (NOT COMPLETED!)
      const task = await fixture.prisma.task.findUniqueOrThrow({ where: { id: fixture.taskAId } });
      expect(task.status).toBe(TaskStatus.IN_PROGRESS);

      // Verify no running timer
      const runningCount = await fixture.prisma.taskTimeEntry.count({
        where: { userId: fixture.emp1DeptAId, endedAt: null },
      });
      expect(runningCount).toBe(0);
    });
  });
}
