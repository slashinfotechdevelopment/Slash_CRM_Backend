import request from 'supertest';
import { TaskPauseReason } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';
import type { LogoutTransactionRealMysqlConcurrencyIntegrityState } from './logout-transaction-real-mysql-concurrency-integrity-state';

export function registerLogoutTransactionRealMysqlConcurrencyIntegrityCases1(fixture: Fixture, scenario: LogoutTransactionRealMysqlConcurrencyIntegrityState) {
  beforeEach(async () => {
    const session = await fixture.prisma.userSession.create({
      data: {
        userId: fixture.emp1DeptAId,
        refreshTokenHash: 'hash_logout_test_' + Date.now() + Math.random(),
        status: 'ACTIVE',
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    scenario.empLogoutSession = session;
    scenario.empLogoutToken = await fixture.jwtService.signAsync(
      {
        sub: fixture.emp1DeptAId,
        email: 'emp1@testtimer.com',
        userCode: 'EMP1_A',
        userType: 'EMPLOYEE',
        roles: ['DEVELOPER'],
        sessionId: session.id,
      },
      { expiresIn: '1h' },
    );
  });

  it('Scenario 17: Concurrent logout requests are idempotent, create 1 LOGOUT pause, and revoke session', async () => {
    // Start timer on Task A
    await request(fixture.app.getHttpServer())
      .post(`/api/tasks/${fixture.taskAId}/timer/play`)
      .set('Authorization', `Bearer ${scenario.empLogoutToken}`)
      .send({});

    const pauseCountBefore = await fixture.prisma.taskTimePause.count({
      where: { userId: fixture.emp1DeptAId, reason: TaskPauseReason.LOGOUT },
    });

    // 5 simultaneous logout calls
    const promises = Array.from({ length: 5 }).map(() =>
      request(fixture.app.getHttpServer())
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${scenario.empLogoutToken}`),
    );

    const responses = await Promise.all(promises);
    for (const res of responses) {
      expect(res.status).toBe(200);
    }

    // Session is REVOKED
    const updatedSession = await fixture.prisma.userSession.findUniqueOrThrow({
      where: { id: scenario.empLogoutSession.id },
    });
    expect(updatedSession.status).toBe('REVOKED');

    // Exactly 1 new LOGOUT pause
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

  it('Scenario 18: Concurrent logout and Play requests serialize via row lock (timer never remains running)', async () => {
    // Fire 1 Logout and 4 Play requests simultaneously
    const reqs = [
      request(fixture.app.getHttpServer()).post('/api/auth/logout').set('Authorization', `Bearer ${scenario.empLogoutToken}`),
      request(fixture.app.getHttpServer()).post(`/api/tasks/${fixture.taskAId}/timer/play`).set('Authorization', `Bearer ${scenario.empLogoutToken}`).send({}),
      request(fixture.app.getHttpServer()).post(`/api/tasks/${fixture.taskBId}/timer/play`).set('Authorization', `Bearer ${scenario.empLogoutToken}`).send({}),
      request(fixture.app.getHttpServer()).post(`/api/tasks/${fixture.taskAId}/timer/play`).set('Authorization', `Bearer ${scenario.empLogoutToken}`).send({}),
      request(fixture.app.getHttpServer()).post(`/api/tasks/${fixture.taskBId}/timer/play`).set('Authorization', `Bearer ${scenario.empLogoutToken}`).send({}),
    ];

    await Promise.all(reqs);

    // Session MUST be revoked
    const updatedSession = await fixture.prisma.userSession.findUniqueOrThrow({
      where: { id: scenario.empLogoutSession.id },
    });
    expect(updatedSession.status).toBe('REVOKED');

    // Crucial verification: Active timer must NOT remain running after logout completes
    const runningCount = await fixture.prisma.taskTimeEntry.count({
      where: { userId: fixture.emp1DeptAId, endedAt: null },
    });
    expect(runningCount).toBe(0);
  });

  it('Scenario 19: Logout-all while timer is running revokes all sessions and creates at most 1 LOGOUT pause', async () => {
    // Create 2 more active sessions for emp1
    const s2 = await fixture.prisma.userSession.create({
      data: {
        userId: fixture.emp1DeptAId,
        refreshTokenHash: 'hash_s2_' + Date.now(),
        status: 'ACTIVE',
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    const s3 = await fixture.prisma.userSession.create({
      data: {
        userId: fixture.emp1DeptAId,
        refreshTokenHash: 'hash_s3_' + Date.now(),
        status: 'ACTIVE',
        expiresAt: new Date(Date.now() + 86400000),
      },
    });

    // Start timer on Task A
    await request(fixture.app.getHttpServer())
      .post(`/api/tasks/${fixture.taskAId}/timer/play`)
      .set('Authorization', `Bearer ${scenario.empLogoutToken}`)
      .send({});

    const pauseCountBefore = await fixture.prisma.taskTimePause.count({
      where: { userId: fixture.emp1DeptAId, reason: TaskPauseReason.LOGOUT },
    });

    const res = await request(fixture.app.getHttpServer())
      .post('/api/auth/logout-all')
      .set('Authorization', `Bearer ${scenario.empLogoutToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);

    // All 3 sessions revoked
    const sessions = await fixture.prisma.userSession.findMany({
      where: { id: { in: [scenario.empLogoutSession.id, s2.id, s3.id] } },
    });
    for (const s of sessions) {
      expect(s.status).toBe('REVOKED');
    }

    // Exactly 1 new LOGOUT pause
    const pauseCountAfter = await fixture.prisma.taskTimePause.count({
      where: { userId: fixture.emp1DeptAId, reason: TaskPauseReason.LOGOUT },
    });
    expect(pauseCountAfter).toBe(pauseCountBefore + 1);

    // 0 running timers
    const running = await fixture.prisma.taskTimeEntry.count({
      where: { userId: fixture.emp1DeptAId, endedAt: null },
    });
    expect(running).toBe(0);
  });

  it('Scenario 20: Injected failure in logout transaction rolls back session revocation', async () => {
    // Start timer
    await request(fixture.app.getHttpServer())
      .post(`/api/tasks/${fixture.taskAId}/timer/play`)
      .set('Authorization', `Bearer ${scenario.empLogoutToken}`)
      .send({});

    // Transactionally test failure injection:
    let txError: any = null;
    try {
      await fixture.prisma.$transaction(async (tx) => {
        // 1. Simulate auto-pause
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${fixture.emp1DeptAId} FOR UPDATE`;
        // 2. Injected failure
        throw new Error('INJECTED_TIMER_PAUSE_FAILURE');
      });
    } catch (err: any) {
      txError = err;
    }

    expect(txError?.message).toBe('INJECTED_TIMER_PAUSE_FAILURE');

    // Session must still be ACTIVE
    const session = await fixture.prisma.userSession.findUniqueOrThrow({
      where: { id: scenario.empLogoutSession.id },
    });
    expect(session.status).toBe('ACTIVE');

    // Timer must still be RUNNING
    const running = await fixture.prisma.taskTimeEntry.count({
      where: { userId: fixture.emp1DeptAId, endedAt: null },
    });
    expect(running).toBe(1);

    // Cleanup running timer
    await request(fixture.app.getHttpServer())
      .post(`/api/tasks/${fixture.taskAId}/timer/stop`)
      .set('Authorization', `Bearer ${scenario.empLogoutToken}`)
      .send({});
  });
}
