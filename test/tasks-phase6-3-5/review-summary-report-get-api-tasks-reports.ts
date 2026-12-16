import request from 'supertest';
import { TaskReviewOutcome, TaskStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerReviewSummaryReportGetApiTasksReports(fixture: Fixture) {
  describe('9. Review Summary Report (GET /api/tasks/reports/reviews)', () => {
    it('Scenario 16: Returns review outcome counts and computes average review turnaround duration', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Review Metric Task',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.IN_REVIEW,
      });

      // 1. Pending review
      await fixture.prisma.taskReview.create({
        data: {
          taskId: task.id,
          roundNumber: 1,
          submitterId: fixture.emp1DeptAId,
          outcome: TaskReviewOutcome.PENDING,
          submittedAt: new Date(),
        },
      });

      // 2. Finalized review: 3600 seconds turnaround (1 hour)
      const submittedAt = new Date(Date.now() - 3600 * 1000);
      const reviewedAt = new Date();
      await fixture.prisma.taskReview.create({
        data: {
          taskId: task.id,
          roundNumber: 2,
          submitterId: fixture.emp1DeptAId,
          reviewerId: fixture.managerDeptAId,
          outcome: TaskReviewOutcome.APPROVED,
          submittedAt,
          reviewedAt,
        },
      });

      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/reports/reviews')
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      const data = res.body.data;
      expect(data.awaitingReviewCount).toBeGreaterThanOrEqual(1);
      expect(data.approvedCount).toBeGreaterThanOrEqual(1);
      expect(data.turnaroundMetrics.finalizedCount).toBeGreaterThanOrEqual(1);
      expect(data.turnaroundMetrics.avgTurnaroundSeconds).toBeGreaterThanOrEqual(3500);
    });

    it('Scenario 17: Employee with OWN scope is rejected from review reports (403 Forbidden)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/reports/reviews')
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(403);

      expect(res.body.success).toBe(false);
    });
  });
}
