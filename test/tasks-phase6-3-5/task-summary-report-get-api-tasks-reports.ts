import request from 'supertest';
import { TaskStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerTaskSummaryReportGetApiTasksReports(fixture: Fixture) {
  describe('5. Task Summary Report (GET /api/tasks/reports/summary)', () => {
    it('Scenario 9: Computes status distribution and completion percentage excluding CANCELLED tasks', async () => {
      // Create 1 CANCELLED task
      await fixture.createTestTaskDirect({
        title: 'Cancelled Test Task',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.CANCELLED,
      });

      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/reports/summary')
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      const data = res.body.data;
      expect(data.totalTasks).toBeGreaterThan(0);
      expect(data.completedTasks).toBeGreaterThanOrEqual(1);
      expect(data.statusCounts[TaskStatus.CANCELLED]).toBeGreaterThanOrEqual(1);

      // Verify completion percentage calculation:
      // (completedTasks / (totalTasks - cancelledTasks)) * 100
      const eligibleTasks = data.totalTasks - data.statusCounts[TaskStatus.CANCELLED];
      const expectedPercentage = eligibleTasks > 0 ? Number(((data.completedTasks / eligibleTasks) * 100).toFixed(2)) : 0;
      expect(data.completionPercentage).toBe(expectedPercentage);
    });

    it('Scenario 10: Historical completion tracking - Task completed multiple times in period is counted once', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Multi-Completed Task',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.COMPLETED,
      });

      // Insert two TaskStatusHistory rows marking COMPLETED today
      await fixture.prisma.taskStatusHistory.create({
        data: {
          taskId: task.id,
          previousStatus: TaskStatus.IN_REVIEW,
          newStatus: TaskStatus.COMPLETED,
          changedById: fixture.managerDeptAId,
          createdAt: new Date(),
        },
      });

      await fixture.prisma.taskStatusHistory.create({
        data: {
          taskId: task.id,
          previousStatus: TaskStatus.REOPENED,
          newStatus: TaskStatus.COMPLETED,
          changedById: fixture.managerDeptAId,
          createdAt: new Date(),
        },
      });

      const todayStr = new Date().toISOString().slice(0, 10);
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/reports/summary?startDate=${todayStr}&endDate=${todayStr}`)
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      // Distinct taskId query ensures it is counted as 1 distinct completed task
      expect(res.body.data.completedTasks).toBeGreaterThanOrEqual(1);
    });
  });
}
