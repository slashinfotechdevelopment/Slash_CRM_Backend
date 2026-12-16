import request from 'supertest';
import { TaskPauseReason } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerLogoutLogoutAllAutoPauseIntegration(fixture: Fixture) {
  describe('6. Logout & Logout-All Auto-Pause Integration', () => {
    it('Scenario 7: Logout automatically pauses running timer with LOGOUT reason', async () => {
      // 1. Resume Task A
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskAId}/timer/resume`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({});

      // Confirm timer is running
      let active = await fixture.prisma.taskTimeEntry.findFirst({
        where: { userId: fixture.emp1DeptAId, endedAt: null },
      });
      expect(active).toBeDefined();

      // 2. Perform Logout
      const logoutRes = await request(fixture.app.getHttpServer())
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(200);

      expect(logoutRes.body.success).toBe(true);

      // 3. Verify timer auto-paused with reason LOGOUT
      active = await fixture.prisma.taskTimeEntry.findFirst({
        where: { userId: fixture.emp1DeptAId, endedAt: null },
      });
      expect(active).toBeNull(); // 0 running timers

      const logoutPause = await fixture.prisma.taskTimePause.findFirst({
        where: { userId: fixture.emp1DeptAId, reason: TaskPauseReason.LOGOUT },
        orderBy: { pausedAt: 'desc' },
      });
      expect(logoutPause).toBeDefined();
      expect(logoutPause?.reason).toBe(TaskPauseReason.LOGOUT);

      // 4. Verify session revoked
      const session = await fixture.prisma.userSession.findUniqueOrThrow({
        where: { id: fixture.emp1SessionId },
      });
      expect(session.status).toBe('REVOKED');
    });

    it('Scenario 8: Logout-all automatically pauses running timer exactly once', async () => {
      // Re-create active session and token for emp1
      const newSession = await fixture.prisma.userSession.create({
        data: {
          userId: fixture.emp1DeptAId,
          refreshTokenHash: 'hash_logout_all',
          status: 'ACTIVE',
          expiresAt: new Date(Date.now() + 86400000),
        },
      });
      const newToken = await fixture.jwtService.signAsync(
        {
          sub: fixture.emp1DeptAId,
          email: 'emp1@test.com',
          userCode: 'EMP1',
          userType: 'EMPLOYEE',
          roles: ['DEVELOPER'],
          sessionId: newSession.id,
        },
        { },
      );

      // Start timer on Task B
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskBId}/timer/play`)
        .set('Authorization', `Bearer ${newToken}`)
        .send({});

      const pauseCountBefore = await fixture.prisma.taskTimePause.count({
        where: { userId: fixture.emp1DeptAId, reason: TaskPauseReason.LOGOUT },
      });

      // Call logout-all
      const res = await request(fixture.app.getHttpServer())
        .post('/api/auth/logout-all')
        .set('Authorization', `Bearer ${newToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);

      // Exactly 1 new LOGOUT pause record created
      const pauseCountAfter = await fixture.prisma.taskTimePause.count({
        where: { userId: fixture.emp1DeptAId, reason: TaskPauseReason.LOGOUT },
      });
      expect(pauseCountAfter).toBe(pauseCountBefore + 1);

      // 0 running timers
      const runningCount = await fixture.prisma.taskTimeEntry.count({
        where: { userId: fixture.emp1DeptAId, endedAt: null },
      });
      expect(runningCount).toBe(0);
    });

    it('Scenario 9: Next login does NOT automatically resume timer', async () => {
      // Simulate next day login: create fresh session and query active timer
      const loginSession = await fixture.prisma.userSession.create({
        data: {
          userId: fixture.emp1DeptAId,
          refreshTokenHash: 'hash_next_day_login',
          status: 'ACTIVE',
          expiresAt: new Date(Date.now() + 86400000),
        },
      });
      const loginToken = await fixture.jwtService.signAsync(
        {
          sub: fixture.emp1DeptAId,
          email: 'emp1@test.com',
          userCode: 'EMP1',
          userType: 'EMPLOYEE',
          roles: ['DEVELOPER'],
          sessionId: loginSession.id,
        },
        { },
      );

      const activeRes = await request(fixture.app.getHttpServer())
        .get('/api/tasks/timer/active')
        .set('Authorization', `Bearer ${loginToken}`)
        .expect(200);

      expect(activeRes.body.success).toBe(true);
      expect(activeRes.body.data.isRunning).toBe(false);
      expect(activeRes.body.data.isPaused).toBe(true); // paused from previous logout
    });
  });
}
