import request from 'supertest';
import { TaskPauseReason } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerPauseReasonRulesImpersonationPrevention(fixture: Fixture) {
  describe('5. Pause Reason Rules & Impersonation Prevention', () => {
    it('Scenario 12a: Rejects manual submission of system reason TASK_SWITCH', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskAId}/timer/pause`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ reason: TaskPauseReason.TASK_SWITCH })
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.message.toLowerCase()).toContain('system-generated');
    });

    it('Scenario 12b: Rejects manual submission of system reason LOGOUT', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskAId}/timer/pause`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ reason: TaskPauseReason.LOGOUT })
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.message.toLowerCase()).toContain('system-generated');
    });

    it('Scenario 12e: Rejects manual submission of system reason TASK_STATUS_CHANGE', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskAId}/timer/pause`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ reason: TaskPauseReason.TASK_STATUS_CHANGE })
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.message.toLowerCase()).toContain('system-generated');
    });

    it('Scenario 12c: Rejects OTHER pause reason without customDescription', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskAId}/timer/pause`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ reason: TaskPauseReason.OTHER })
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Validation failed. Please verify the submitted information.');
      expect(JSON.stringify(res.body.errors)).toContain('customDescription');
    });

    it('Scenario 12d: Accepts OTHER pause reason with valid customDescription', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskAId}/timer/pause`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({
          reason: TaskPauseReason.OTHER,
          customDescription: 'Doctor appointment consultation',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.pause.reason).toBe(TaskPauseReason.OTHER);
      expect(res.body.data.pause.customDescription).toBe('Doctor appointment consultation');
    });
  });
}
