import request from 'supertest';
import { TaskStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerEmployeePersonalDashboardGetApiTasksDashboard(fixture: Fixture) {
  describe('1. Employee Personal Dashboard (GET /api/tasks/dashboard/my)', () => {
    it('Scenario 1: Returns personal counts, status breakdown, and deadlines without peer data leakage', async () => {
      // 1. Create tasks for emp1: 1 TODO, 1 IN_PROGRESS, 1 COMPLETED, 1 overdue, 1 due today
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const today = new Date();
      const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      // Emp1 Task 1: Overdue TODO
      await fixture.createTestTaskDirect({
        title: 'Emp1 Overdue Task',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.TODO,
        dueDate: yesterday,
      });

      // Emp1 Task 2: Due today IN_PROGRESS
      await fixture.createTestTaskDirect({
        title: 'Emp1 Due Today Task',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.IN_PROGRESS,
        dueDate: today,
      });

      // Emp1 Task 3: Completed upcoming
      await fixture.createTestTaskDirect({
        title: 'Emp1 Completed Task',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.COMPLETED,
        dueDate: nextWeek,
      });

      // Emp1 Task 4: Own unassigned draft
      await fixture.createTestTaskDirect({
        title: 'Emp1 Unassigned Draft',
        createdById: fixture.emp1DeptAId,
        assigneeId: null,
        departmentId: fixture.deptAId,
        status: TaskStatus.TODO,
      });

      // Peer Task (Emp2) - Must NOT be exposed to Emp1
      await fixture.createTestTaskDirect({
        title: 'Emp2 Confidential Task',
        createdById: fixture.emp2DeptAId,
        assigneeId: fixture.emp2DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.TODO,
      });

      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/dashboard/my')
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      const data = res.body.data;

      // 4 total tasks for emp1 (3 assigned + 1 unassigned draft)
      expect(data.totalTasks).toBe(4);
      expect(data.assignedTasks).toBe(3);
      expect(data.ownUnassignedDrafts).toBe(1);

      // Status breakdown
      expect(data.statusCounts[TaskStatus.TODO]).toBe(2);
      expect(data.statusCounts[TaskStatus.IN_PROGRESS]).toBe(1);
      expect(data.statusCounts[TaskStatus.COMPLETED]).toBe(1);

      // Deadlines
      expect(data.deadlines.overdueTasks).toBe(1);
      expect(data.deadlines.dueTodayTasks).toBe(1);

      // Verify timer telemetry structure exists
      expect(data.timerTelemetry).toBeDefined();
      expect(data.timerTelemetry.todayWorkingSeconds).toBeGreaterThanOrEqual(0);
    });

    it('Scenario 2: Deduplication - Task both created by and assigned to actor is counted exactly once', async () => {
      await fixture.createTestTaskDirect({
        title: 'Deduplicated Task',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.IN_PROGRESS,
      });

      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks/dashboard/my')
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(200);

      // Status count for IN_PROGRESS should have incremented by exactly 1
      expect(res.body.data.statusCounts[TaskStatus.IN_PROGRESS]).toBe(2);
    });
  });
}
