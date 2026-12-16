import request from 'supertest';

import type { Fixture } from './fixture';

export function registerClientAccountIsolation(fixture: Fixture) {
  describe('4. Client Account Isolation', () => {
    it('Scenario 8: retired CLIENT identities are rejected with 401 Unauthorized across all dashboards and reports', async () => {
      await request(fixture.app.getHttpServer())
        .get('/api/tasks/dashboard/my')
        .set('Authorization', `Bearer ${fixture.clientToken}`)
        .expect(401);

      await request(fixture.app.getHttpServer())
        .get('/api/tasks/dashboard/team')
        .set('Authorization', `Bearer ${fixture.clientToken}`)
        .expect(401);

      await request(fixture.app.getHttpServer())
        .get('/api/tasks/dashboard/organization')
        .set('Authorization', `Bearer ${fixture.clientToken}`)
        .expect(401);

      await request(fixture.app.getHttpServer())
        .get('/api/tasks/reports/summary')
        .set('Authorization', `Bearer ${fixture.clientToken}`)
        .expect(401);

      await request(fixture.app.getHttpServer())
        .get('/api/tasks/reports/working-hours')
        .set('Authorization', `Bearer ${fixture.clientToken}`)
        .expect(401);
    });
  });
}
