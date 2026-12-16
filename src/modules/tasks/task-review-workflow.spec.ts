import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { TaskPauseReason, TaskReviewOutcome, TaskStatus } from '../../generated/prisma/client';
import { createTaskWorkflowFixture } from './utils/task-workflow-fixture.util';

describe('TasksWorkflowService (Unit Tests)', () => {
  let fixture: Awaited<ReturnType<typeof createTaskWorkflowFixture>>;

  beforeEach(async () => {
    fixture = await createTaskWorkflowFixture();
  });

  describe('validateStatusTransition', () => {
    it('should allow valid transitions from TODO to IN_PROGRESS, IN_REVIEW, and CANCELLED', () => {
      expect(() =>
        fixture.taskWorkflowAccessService.validateStatusTransition(TaskStatus.TODO, TaskStatus.IN_PROGRESS, 'EMPLOYEE', true, false),
      ).not.toThrow();
      expect(() =>
        fixture.taskWorkflowAccessService.validateStatusTransition(TaskStatus.TODO, TaskStatus.IN_REVIEW, 'EMPLOYEE', true, false),
      ).not.toThrow();
      expect(() =>
        fixture.taskWorkflowAccessService.validateStatusTransition(TaskStatus.TODO, TaskStatus.CANCELLED, 'EMPLOYEE', true, false),
      ).not.toThrow();
    });

    it('should reject invalid transitions from TODO directly to COMPLETED or ON_HOLD', () => {
      expect(() =>
        fixture.taskWorkflowAccessService.validateStatusTransition(TaskStatus.TODO, TaskStatus.COMPLETED, 'EMPLOYEE', true, false),
      ).toThrow(BadRequestException);
      expect(() =>
        fixture.taskWorkflowAccessService.validateStatusTransition(TaskStatus.TODO, TaskStatus.ON_HOLD, 'EMPLOYEE', true, false),
      ).toThrow(BadRequestException);
    });

    it('should prevent ordinary employee from completing task directly without review approval', () => {
      expect(() =>
        fixture.taskWorkflowAccessService.validateStatusTransition(TaskStatus.IN_PROGRESS, TaskStatus.COMPLETED, 'EMPLOYEE', true, false),
      ).toThrow(ForbiddenException);
    });

    it('should allow supervisor with tasks.approve to complete task directly if not assignee', () => {
      expect(() =>
        fixture.taskWorkflowAccessService.validateStatusTransition(TaskStatus.IN_PROGRESS, TaskStatus.COMPLETED, 'ADMIN', false, true),
      ).not.toThrow();
    });

    it('should allow Super Admin to transition to any valid target status', () => {
      expect(() =>
        fixture.taskWorkflowAccessService.validateStatusTransition(TaskStatus.IN_PROGRESS, TaskStatus.COMPLETED, 'SUPER_ADMIN', true, true),
      ).not.toThrow();
    });

    it('should reject direct jump from IN_REVIEW to COMPLETED without approval permission', () => {
      expect(() =>
        fixture.taskWorkflowAccessService.validateStatusTransition(TaskStatus.IN_REVIEW, TaskStatus.COMPLETED, 'EMPLOYEE', true, false),
      ).toThrow(ForbiddenException);
    });
  });

  describe('submitTaskForReview', () => {
    it('should reject unassigned draft task submission', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({
        id: 'task_1',
        assigneeId: null,
        status: TaskStatus.TODO,
        deletedAt: null,
      });

      await expect(
        fixture.taskReviewService.submitTaskForReview('task_1', 'user_1', 'EMPLOYEE', {}),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject submission of task assigned to another employee', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({
        id: 'task_1',
        assigneeId: 'user_other',
        status: TaskStatus.IN_PROGRESS,
        deletedAt: null,
      });

      await expect(
        fixture.taskReviewService.submitTaskForReview('task_1', 'user_1', 'EMPLOYEE', {}),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should auto-pause running timer and advance task to IN_REVIEW on valid submission', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({
        id: 'task_1',
        assigneeId: 'user_1',
        status: TaskStatus.IN_PROGRESS,
        deletedAt: null,
      });
      fixture.prismaMock.taskReview.findFirst.mockResolvedValue(null);
      fixture.prismaMock.taskReview.create.mockResolvedValue({
        id: 'rev_1',
        taskId: 'task_1',
        roundNumber: 1,
        outcome: TaskReviewOutcome.PENDING,
      });
      fixture.prismaMock.task.update.mockResolvedValue({ id: 'task_1', status: TaskStatus.IN_REVIEW });

      const res = await fixture.taskReviewService.submitTaskForReview('task_1', 'user_1', 'EMPLOYEE', {
        notes: 'Ready for review',
      });

      expect(res.success).toBe(true);
      expect(res.data.status).toBe(TaskStatus.IN_REVIEW);
      expect(res.data.roundNumber).toBe(1);
      expect(fixture.taskTimerAutoPauseServiceMock.autoPauseRunningTask).toHaveBeenCalledWith(
        'user_1',
        TaskPauseReason.TASK_STATUS_CHANGE,
        'Task submitted for review',
        fixture.prismaMock,
      );
    });
  });

  describe('approveTaskReview', () => {
    it('should reject approval with anti-self-approval if actor is the assignee', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({
        id: 'task_1',
        assigneeId: 'user_1',
        status: TaskStatus.IN_REVIEW,
        deletedAt: null,
      });
      fixture.prismaMock.taskReview.findFirst.mockResolvedValue({
        id: 'rev_1',
        taskId: 'task_1',
        roundNumber: 1,
        submitterId: 'user_1',
        outcome: TaskReviewOutcome.PENDING,
      });

      await expect(
        fixture.taskReviewDecisionService.approveTaskReview('task_1', 'rev_1', 'user_1', 'EMPLOYEE', { feedback: 'Self approve' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should successfully approve task review and mark task COMPLETED by authorized reviewer', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({
        id: 'task_1',
        assigneeId: 'user_dev',
        status: TaskStatus.IN_REVIEW,
        deletedAt: null,
      });
      fixture.prismaMock.taskReview.findFirst.mockResolvedValue({
        id: 'rev_1',
        taskId: 'task_1',
        roundNumber: 1,
        submitterId: 'user_dev',
        outcome: TaskReviewOutcome.PENDING,
      });
      fixture.prismaMock.taskReview.update.mockResolvedValue({
        id: 'rev_1',
        outcome: TaskReviewOutcome.APPROVED,
        reviewerId: 'user_mgr',
      });
      fixture.prismaMock.task.update.mockResolvedValue({ id: 'task_1', status: TaskStatus.COMPLETED });

      const res = await fixture.taskReviewDecisionService.approveTaskReview('task_1', 'rev_1', 'user_mgr', 'EMPLOYEE', {
        feedback: 'Great job!',
        rating: 5,
      });

      expect(res.success).toBe(true);
      expect(res.data.status).toBe(TaskStatus.COMPLETED);
      expect(fixture.prismaMock.task.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'task_1' },
          data: { status: TaskStatus.COMPLETED, progress: 100 },
        }),
      );
    });
  });

  describe('requestChangesOnReview', () => {
    it('should reject request changes if actor is the submitter/assignee', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({
        id: 'task_1',
        assigneeId: 'user_1',
        status: TaskStatus.IN_REVIEW,
        deletedAt: null,
      });
      fixture.prismaMock.taskReview.findFirst.mockResolvedValue({
        id: 'rev_1',
        submitterId: 'user_1',
        outcome: TaskReviewOutcome.PENDING,
      });

      await expect(
        fixture.taskReviewDecisionService.requestChangesOnReview('task_1', 'rev_1', 'user_1', 'EMPLOYEE', { feedback: 'Need fix' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should update review to CHANGES_REQUESTED and task status to REOPENED', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({
        id: 'task_1',
        assigneeId: 'user_dev',
        status: TaskStatus.IN_REVIEW,
        deletedAt: null,
      });
      fixture.prismaMock.taskReview.findFirst.mockResolvedValue({
        id: 'rev_1',
        submitterId: 'user_dev',
        outcome: TaskReviewOutcome.PENDING,
      });
      fixture.prismaMock.taskReview.update.mockResolvedValue({
        id: 'rev_1',
        outcome: TaskReviewOutcome.CHANGES_REQUESTED,
      });

      const res = await fixture.taskReviewDecisionService.requestChangesOnReview('task_1', 'rev_1', 'user_mgr', 'EMPLOYEE', {
        feedback: 'Missing test coverage for edge case',
      });

      expect(res.success).toBe(true);
      expect(res.data.status).toBe(TaskStatus.REOPENED);
      expect(fixture.prismaMock.task.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'task_1' },
          data: { status: TaskStatus.REOPENED },
        }),
      );
    });
  });
});
