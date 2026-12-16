import request from 'supertest';
import { TaskPauseReason } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerSecurityBoundariesCrossEmployeeIsolation(fixture: Fixture) {
  describe('7. Security Boundaries & Cross-Employee Isolation', () => {
    it('Scenario 10: Another employee CANNOT pause or resume someone else’s timer', async () => {
      // emp1 owns task A, emp2 is in Dept A (has tasks.view DEPARTMENT scope, so can view task A, but is not assignee)
      const resPause = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskAId}/timer/pause`)
        .set('Authorization', `Bearer ${fixture.emp2DeptAToken}`)
        .send({ reason: TaskPauseReason.LUNCH })
        .expect(403);

      expect(resPause.body.success).toBe(false);
      expect(resPause.body.message).toContain('assigned to you');

      const resResume = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskAId}/timer/resume`)
        .set('Authorization', `Bearer ${fixture.emp2DeptAToken}`)
        .send({})
        .expect(403);

      expect(resResume.body.success).toBe(false);
      expect(resResume.body.message).toContain('assigned to you');

      // Colleague in another department (Dept B) cannot even view task A (404)
      const resCrossDept = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskAId}/timer/pause`)
        .set('Authorization', `Bearer ${fixture.emp3DeptBToken}`)
        .send({ reason: TaskPauseReason.LUNCH })
        .expect(404);

      expect(resCrossDept.body.success).toBe(false);
    });

    it('Scenario 11: Admin in Dept A cannot view Dept B task time entries or summary', async () => {
      const resEntries = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${fixture.taskDeptBId}/time-entries`)
        .set('Authorization', `Bearer ${fixture.adminDeptAToken}`)
        .expect(404);

      expect(resEntries.body.success).toBe(false);

      const resSummary = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${fixture.taskDeptBId}/time-summary`)
        .set('Authorization', `Bearer ${fixture.adminDeptAToken}`)
        .expect(404);

      expect(resSummary.body.success).toBe(false);
    });
  });
}
