import request from 'supertest';
import { DataScope, PermissionEffect, TaskPauseReason, TaskReviewOutcome, TaskStatus, TaskTimerStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerTaskSubmissionForReview(fixture: Fixture) {
  describe('2. Task Submission for Review', () => {
    it('Scenario 8: Submitting unassigned draft task is rejected (400 Bad Request)', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Draft Task Without Assignee',
        createdById: fixture.emp1DeptAId,
        assigneeId: null,
        departmentId: fixture.deptAId,
        status: TaskStatus.TODO,
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/submit`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ notes: 'Submitting draft' })
        .expect(400);

      expect(res.body.message).toContain('Cannot submit an unassigned draft task');
    });

    it('Scenario 9: Employee submitting another employee’s task is rejected (403 Forbidden)', async () => {
      // Grant emp1 DEPARTMENT scope on tasks.view and tasks.submit so task is visible, but submission of peer's task is forbidden
      const taskSubmitPerm = await fixture.prisma.permission.findFirstOrThrow({ where: { code: 'tasks.submit' } });
      await fixture.prisma.userPermission.upsert({
        where: { userId_permissionId: { userId: fixture.emp1DeptAId, permissionId: taskSubmitPerm.id } },
        update: { effect: PermissionEffect.ALLOW, dataScope: DataScope.DEPARTMENT },
        create: { userId: fixture.emp1DeptAId, permissionId: taskSubmitPerm.id, effect: PermissionEffect.ALLOW, dataScope: DataScope.DEPARTMENT },
      });

      const task = await fixture.createTestTaskDirect({
        title: 'Assigned to Emp 2',
        createdById: fixture.emp2DeptAId,
        assigneeId: fixture.emp2DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.IN_PROGRESS,
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/submit`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ notes: 'Attempting to submit colleague task' })
        .expect(403);

      expect(res.body.message).toContain('You can only submit tasks assigned to you');
    });

    it('Scenario 10: Submitting task auto-pauses running timer, sets status IN_REVIEW, and creates Round 1 TaskReview', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Task for Timer Auto-Pause and Submission',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.TODO,
      });

      // Start working on task
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/timer/play`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({})
        .expect(200);

      // Verify timer is running
      let activeTimer = await fixture.prisma.taskTimeEntry.findFirst({
        where: { taskId: task.id, userId: fixture.emp1DeptAId, status: TaskTimerStatus.RUNNING },
      });
      expect(activeTimer).not.toBeNull();

      // Submit for review
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/submit`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ notes: 'Code ready for initial review' })
        .expect(200);

      expect(res.body.data.status).toBe(TaskStatus.IN_REVIEW);
      expect(res.body.data.roundNumber).toBe(1);

      // Verify timer was automatically paused
      activeTimer = await fixture.prisma.taskTimeEntry.findFirst({
        where: { taskId: task.id, userId: fixture.emp1DeptAId, status: TaskTimerStatus.RUNNING },
      });
      expect(activeTimer).toBeNull();

      const pause = await fixture.prisma.taskTimePause.findFirst({
        where: { taskId: task.id, userId: fixture.emp1DeptAId },
      });
      expect(pause).not.toBeNull();
      expect(pause?.reason).toBe(TaskPauseReason.TASK_STATUS_CHANGE);
      expect(pause?.customDescription).toContain('Task submitted for review');

      // Verify TaskReview record in DB
      const review = await fixture.prisma.taskReview.findFirst({
        where: { taskId: task.id, roundNumber: 1 },
      });
      expect(review).not.toBeNull();
      expect(review?.outcome).toBe(TaskReviewOutcome.PENDING);
      expect(review?.submissionNotes).toBe('Code ready for initial review');
    });

    it('Scenario 10b: Rejects manual submission of protected system reason TASK_STATUS_CHANGE', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Task for Manual Pause Rejection',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.TODO,
      });

      // Play timer
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/timer/play`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({})
        .expect(200);

      // Attempt manual pause with TASK_STATUS_CHANGE
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/timer/pause`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ reason: TaskPauseReason.TASK_STATUS_CHANGE })
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.message.toLowerCase()).toContain('system-generated');
    });

    it('Scenario 10c: Direct status change to ON_HOLD auto-pauses timer with TASK_STATUS_CHANGE reason', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Task for Status Change Auto-Pause',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.TODO,
      });

      // 1. Play timer (advances to IN_PROGRESS)
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/timer/play`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({})
        .expect(200);

      let running = await fixture.prisma.taskTimeEntry.findFirst({
        where: { taskId: task.id, userId: fixture.emp1DeptAId, status: TaskTimerStatus.RUNNING },
      });
      expect(running).not.toBeNull();

      // 2. Change status to ON_HOLD via PATCH /api/tasks/:id
      const res = await request(fixture.app.getHttpServer())
        .patch(`/api/tasks/${task.id}`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ status: TaskStatus.ON_HOLD, statusComment: 'Waiting for client asset' })
        .expect(200);

      expect(res.body.data.status).toBe(TaskStatus.ON_HOLD);

      // 3. Verify timer was auto-paused
      running = await fixture.prisma.taskTimeEntry.findFirst({
        where: { taskId: task.id, userId: fixture.emp1DeptAId, status: TaskTimerStatus.RUNNING },
      });
      expect(running).toBeNull();

      const pause = await fixture.prisma.taskTimePause.findFirst({
        where: { taskId: task.id, userId: fixture.emp1DeptAId },
      });
      expect(pause).not.toBeNull();
      expect(pause?.reason).toBe(TaskPauseReason.TASK_STATUS_CHANGE);
      expect(pause?.customDescription).toContain('Task status changed to ON_HOLD');

      const activity = await fixture.prisma.taskActivityLog.findFirst({
        where: { taskId: task.id, action: 'TIMER_PAUSED_STATUS_CHANGE' },
      });
      expect(activity).not.toBeNull();
    });

    it('Scenario 10d: Atomicity verification - Failed workflow status update rolls back timer pause', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Task for Atomicity Test',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.TODO,
      });

      // 1. Play timer
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/timer/play`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({})
        .expect(200);

      // 2. Attempt invalid status update (e.g. IN_PROGRESS -> COMPLETED without permission)
      // Employee cannot transition directly to COMPLETED -> 403 Forbidden
      await request(fixture.app.getHttpServer())
        .patch(`/api/tasks/${task.id}`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ status: TaskStatus.COMPLETED })
        .expect(403);

      // 3. Verify timer remains RUNNING and status is still IN_PROGRESS (no partial pause or status update)
      const running = await fixture.prisma.taskTimeEntry.findFirst({
        where: { taskId: task.id, userId: fixture.emp1DeptAId, status: TaskTimerStatus.RUNNING },
      });
      expect(running).not.toBeNull();

      const currentTask = await fixture.prisma.task.findUnique({ where: { id: task.id } });
      expect(currentTask?.status).toBe(TaskStatus.IN_PROGRESS);

      const pauses = await fixture.prisma.taskTimePause.findMany({
        where: { taskId: task.id, userId: fixture.emp1DeptAId },
      });
      expect(pauses.length).toBe(0);
    });

    it('Scenario 11: Submitting already IN_REVIEW task is rejected (400 Bad Request)', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Already In Review',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.IN_REVIEW,
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/submit`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ notes: 'Resubmit attempt' })
        .expect(400);

      expect(res.body.message).toContain('Cannot submit task for review from status IN_REVIEW');
    });
  });
}
