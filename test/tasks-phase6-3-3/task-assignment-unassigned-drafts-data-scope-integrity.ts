import request from 'supertest';
import { TaskPauseReason, TaskStatus, TaskTimerStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerTaskAssignmentUnassignedDraftsDataScopeIntegrity(fixture: Fixture) {
  describe('12. Task Assignment, Unassigned Drafts & Data Scope Integrity', () => {
    let unassignedTaskId: string;
    let freshEmp1Token: string;

    beforeAll(async () => {
      const draft = await fixture.createTestTaskDirect({
        title: 'Unassigned Draft Task',
        createdById: fixture.emp1DeptAId,
        assigneeId: null,
        departmentId: fixture.deptAId,
        status: TaskStatus.TODO,
      });
      unassignedTaskId = draft.id;
    });

    beforeEach(async () => {
      const s = await fixture.prisma.userSession.create({
        data: {
          userId: fixture.emp1DeptAId,
          refreshTokenHash: 'hash_draft_' + Date.now() + Math.random(),
          status: 'ACTIVE',
          expiresAt: new Date(Date.now() + 86400000),
        },
      });
      freshEmp1Token = await fixture.jwtService.signAsync(
        {
          sub: fixture.emp1DeptAId,
          email: 'emp1@testtimer.com',
          userCode: 'EMP1_A',
          userType: 'EMPLOYEE',
          roles: ['DEVELOPER'],
          sessionId: s.id,
        },
        { expiresIn: '1h' },
      );
    });

    it('Scenario 22: Unassigned draft task cannot be played (400 Bad Request)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${unassignedTaskId}/timer/play`)
        .set('Authorization', `Bearer ${freshEmp1Token}`)
        .send({})
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('unassigned task');
    });

    it('Scenario 23: Task assigned to another employee cannot be operated (403 Forbidden)', async () => {
      // taskDeptBId is assigned to emp3DeptB. emp1 attempts to play it.
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskDeptBId}/timer/play`)
        .set('Authorization', `Bearer ${freshEmp1Token}`)
        .send({});

      expect([403, 404]).toContain(res.status);
      expect(res.body.success).toBe(false);
    });

    it('Scenario 24: Reassigning a task with running timer auto-pauses original employee timer and preserves history', async () => {
      // 1. Play Task A by emp1
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskAId}/timer/play`)
        .set('Authorization', `Bearer ${freshEmp1Token}`)
        .send({});

      // Confirm timer is running
      const active = await fixture.prisma.taskTimeEntry.findFirst({
        where: { userId: fixture.emp1DeptAId, endedAt: null },
      });
      expect(active).toBeDefined();

      // 2. Super Admin reassigns Task A to emp2
      const resReassign = await request(fixture.app.getHttpServer())
        .patch(`/api/tasks/${fixture.taskAId}/assign`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ assigneeId: fixture.emp2DeptAId, reason: 'Reassigned for load balancing' })
        .expect(200);

      expect(resReassign.body.success).toBe(true);

      // 3. Original employee's timer entry was cleanly closed with status PAUSED
      const closedEntry = await fixture.prisma.taskTimeEntry.findUnique({
        where: { id: active!.id },
      });
      expect(closedEntry?.endedAt).not.toBeNull();
      expect(closedEntry?.status).toBe(TaskTimerStatus.PAUSED);
      expect(closedEntry?.durationSeconds).toBeGreaterThanOrEqual(0);

      // 4. An audit pause was created for emp1
      const pause = await fixture.prisma.taskTimePause.findFirst({
        where: { precedingTimeEntryId: active!.id },
      });
      expect(pause).toBeDefined();
      expect(pause?.userId).toBe(fixture.emp1DeptAId);
      expect(pause?.reason).toBe(TaskPauseReason.TASK_SWITCH);
      expect(pause?.customDescription).toContain('reassigned');

      // 5. New assignee does not have a phantom running timer
      const emp2Running = await fixture.prisma.taskTimeEntry.count({
        where: { userId: fixture.emp2DeptAId, endedAt: null },
      });
      expect(emp2Running).toBe(0);

      // Reassign back to emp1 for subsequent tests
      await request(fixture.app.getHttpServer())
        .patch(`/api/tasks/${fixture.taskAId}/assign`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ assigneeId: fixture.emp1DeptAId, reason: 'Restored to emp1' })
        .expect(200);
    });

    it('Scenario 25: Manager can view employee time entries, but CANNOT operate employee timer (403 Forbidden)', async () => {
      // Admin A in Dept A queries time entries of taskA -> 200 OK
      const resView = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${fixture.taskAId}/time-entries`)
        .set('Authorization', `Bearer ${fixture.adminDeptAToken}`)
        .expect(200);

      expect(resView.body.success).toBe(true);

      // Admin A attempts to play timer on taskA (which is assigned to emp1) -> 403 Forbidden
      const resPlay = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.taskAId}/timer/play`)
        .set('Authorization', `Bearer ${fixture.adminDeptAToken}`)
        .send({})
        .expect(403);

      expect(resPlay.body.success).toBe(false);
      expect(resPlay.body.message).toContain('assigned to you');
    });

    it('Scenario 26: retired Client sessions are rejected before checking Task access (401 Unauthorized)', async () => {
      // Client calling get active timer
      const resActive = await request(fixture.app.getHttpServer())
        .get('/api/tasks/timer/active')
        .set('Authorization', `Bearer ${fixture.clientToken}`);

      expect(resActive.status).toBe(401);
      expect(resActive.body.success).toBe(false);

      // Client calling my-time-summary
      const resSummary = await request(fixture.app.getHttpServer())
        .get('/api/tasks/my-time-summary')
        .set('Authorization', `Bearer ${fixture.clientToken}`);

      expect(resSummary.status).toBe(401);
      expect(resSummary.body.success).toBe(false);
    });
  });
}
