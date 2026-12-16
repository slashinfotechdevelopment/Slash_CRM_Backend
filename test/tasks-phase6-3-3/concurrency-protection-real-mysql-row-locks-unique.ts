import request from 'supertest';

import type { Fixture } from './fixture';

export function registerConcurrencyProtectionRealMysqlRowLocksUnique(fixture: Fixture) {
  describe('3. Concurrency Protection (Real MySQL Row Locks & Unique Index)', () => {
    it('Scenario 4: 10 concurrent Play requests for two tasks produce exactly ONE running timer', async () => {
      // 5 requests for Task A, 5 requests for Task B simultaneously
      const promises = [
        request(fixture.app.getHttpServer()).post(`/api/tasks/${fixture.taskAId}/timer/play`).set('Authorization', `Bearer ${fixture.emp1DeptAToken}`).send({}),
        request(fixture.app.getHttpServer()).post(`/api/tasks/${fixture.taskBId}/timer/play`).set('Authorization', `Bearer ${fixture.emp1DeptAToken}`).send({}),
        request(fixture.app.getHttpServer()).post(`/api/tasks/${fixture.taskAId}/timer/play`).set('Authorization', `Bearer ${fixture.emp1DeptAToken}`).send({}),
        request(fixture.app.getHttpServer()).post(`/api/tasks/${fixture.taskBId}/timer/play`).set('Authorization', `Bearer ${fixture.emp1DeptAToken}`).send({}),
        request(fixture.app.getHttpServer()).post(`/api/tasks/${fixture.taskAId}/timer/play`).set('Authorization', `Bearer ${fixture.emp1DeptAToken}`).send({}),
        request(fixture.app.getHttpServer()).post(`/api/tasks/${fixture.taskBId}/timer/play`).set('Authorization', `Bearer ${fixture.emp1DeptAToken}`).send({}),
        request(fixture.app.getHttpServer()).post(`/api/tasks/${fixture.taskAId}/timer/play`).set('Authorization', `Bearer ${fixture.emp1DeptAToken}`).send({}),
        request(fixture.app.getHttpServer()).post(`/api/tasks/${fixture.taskBId}/timer/play`).set('Authorization', `Bearer ${fixture.emp1DeptAToken}`).send({}),
        request(fixture.app.getHttpServer()).post(`/api/tasks/${fixture.taskAId}/timer/play`).set('Authorization', `Bearer ${fixture.emp1DeptAToken}`).send({}),
        request(fixture.app.getHttpServer()).post(`/api/tasks/${fixture.taskBId}/timer/play`).set('Authorization', `Bearer ${fixture.emp1DeptAToken}`).send({}),
      ];

      const responses = await Promise.all(promises);

      // Every response should be 200 (or 409 conflict handled gracefully)
      for (const res of responses) {
        expect([200, 409]).toContain(res.status);
      }

      // Crucial verification: In MySQL, active_user_id unique index + row locks ensure exactly 1 running timer
      const rawCount = await fixture.prisma.$queryRaw<Array<{ count: bigint }>>`
        SELECT COUNT(*) as count FROM task_time_entries WHERE user_id = ${fixture.emp1DeptAId} AND ended_at IS NULL
      `;
      expect(Number(rawCount[0].count)).toBe(1);
    });

    it('Scenario 5: 10 concurrent Play requests for the same task do not create duplicates', async () => {
      const promises = Array.from({ length: 10 }).map(() =>
        request(fixture.app.getHttpServer())
          .post(`/api/tasks/${fixture.taskAId}/timer/play`)
          .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
          .send({}),
      );

      const responses = await Promise.all(promises);
      for (const res of responses) {
        expect([200, 409]).toContain(res.status);
      }

      const rawCount = await fixture.prisma.$queryRaw<Array<{ count: bigint }>>`
        SELECT COUNT(*) as count FROM task_time_entries WHERE user_id = ${fixture.emp1DeptAId} AND ended_at IS NULL
      `;
      expect(Number(rawCount[0].count)).toBe(1);
    });
  });
}
