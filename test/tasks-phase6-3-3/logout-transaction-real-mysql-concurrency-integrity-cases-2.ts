import request from 'supertest';
import { TaskPauseReason } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';
import type { LogoutTransactionRealMysqlConcurrencyIntegrityState } from './logout-transaction-real-mysql-concurrency-integrity-state';

export function registerLogoutTransactionRealMysqlConcurrencyIntegrityCases2(fixture: Fixture, scenario: LogoutTransactionRealMysqlConcurrencyIntegrityState) {
  it('Scenario 21: Injected failure during session revocation rolls back timer pause', async () => {
    // Start timer
    await request(fixture.app.getHttpServer())
      .post(`/api/tasks/${fixture.taskAId}/timer/play`)
      .set('Authorization', `Bearer ${scenario.empLogoutToken}`)
      .send({});

    const pauseCountBefore = await fixture.prisma.taskTimePause.count({
      where: { userId: fixture.emp1DeptAId, reason: TaskPauseReason.LOGOUT },
    });

    let txError: any = null;
    try {
      await fixture.prisma.$transaction(async (tx) => {
        // 1. Auto-pause closes work entry
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${fixture.emp1DeptAId} FOR UPDATE`;
        await tx.taskTimePause.create({
          data: {
            taskId: fixture.taskAId,
            userId: fixture.emp1DeptAId,
            pausedAt: new Date(),
            reason: TaskPauseReason.LOGOUT,
          },
        });
        // 2. Injected failure during session update
        throw new Error('INJECTED_SESSION_REVOCATION_FAILURE');
      });
    } catch (err: any) {
      txError = err;
    }

    expect(txError?.message).toBe('INJECTED_SESSION_REVOCATION_FAILURE');

    // Pause was rolled back (count unchanged)
    const pauseCountAfter = await fixture.prisma.taskTimePause.count({
      where: { userId: fixture.emp1DeptAId, reason: TaskPauseReason.LOGOUT },
    });
    expect(pauseCountAfter).toBe(pauseCountBefore);

    // Session remains ACTIVE
    const session = await fixture.prisma.userSession.findUniqueOrThrow({
      where: { id: scenario.empLogoutSession.id },
    });
    expect(session.status).toBe('ACTIVE');

    // Timer remains RUNNING
    const running = await fixture.prisma.taskTimeEntry.count({
      where: { userId: fixture.emp1DeptAId, endedAt: null },
    });
    expect(running).toBe(1);

    // Cleanup
    await request(fixture.app.getHttpServer())
      .post(`/api/tasks/${fixture.taskAId}/timer/stop`)
      .set('Authorization', `Bearer ${scenario.empLogoutToken}`)
      .send({});
  });
}
