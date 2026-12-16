import request from 'supertest';
import { TaskStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerAdvancedIntervalCalculationHistoricalCompletionDenominatorVerificationCases3(fixture: Fixture) {
  it('Scenario 25: Historical completion percentage strictly satisfies numerator, active/due denominator, and CANCELLED exclusion', async () => {
    // Create dedicated isolated department for Scenario 25
    const dept25 = await fixture.prisma.department.create({
      data: {
        code: `RPT_DEPT_S25_${Date.now()}`.substring(0, 30),
        name: 'Reports Scenario 25 Department',
      },
    });

    // Historical Period: 2026-11-21 to 2026-11-25

    // Task 1: Created before period (Nov 1), completed in period (Nov 22) -> In Numerator & Denominator
    const task1 = await fixture.createTestTaskDirect({
      title: 'Task 1: Pre-created Completed In Period',
      createdById: fixture.emp1DeptAId,
      assigneeId: fixture.emp1DeptAId,
      departmentId: dept25.id,
      startDate: new Date('2026-11-01T00:00:00.000Z'),
      status: TaskStatus.COMPLETED,
    });
    await fixture.prisma.task.update({
      where: { id: task1.id },
      data: { createdAt: new Date('2026-11-01T00:00:00.000Z') },
    });
    await fixture.prisma.taskStatusHistory.create({
      data: {
        taskId: task1.id,
        previousStatus: TaskStatus.IN_REVIEW,
        newStatus: TaskStatus.COMPLETED,
        changedById: fixture.superAdminId,
        createdAt: new Date('2026-11-22T10:00:00.000Z'),
      },
    });

    // Task 2: Created in period (Nov 22), due in period (Nov 24), status TODO -> In Denominator, NOT Numerator
    const task2 = await fixture.createTestTaskDirect({
      title: 'Task 2: Created & Due In Period Open',
      createdById: fixture.emp1DeptAId,
      assigneeId: fixture.emp1DeptAId,
      departmentId: dept25.id,
      dueDate: new Date('2026-11-24T12:00:00.000Z'),
      status: TaskStatus.TODO,
    });
    await fixture.prisma.task.update({
      where: { id: task2.id },
      data: { createdAt: new Date('2026-11-22T08:00:00.000Z') },
    });

    // Task 3: Created before period (Nov 1), completed before period (Nov 10) -> EXCLUDED from Numerator & Denominator
    const task3 = await fixture.createTestTaskDirect({
      title: 'Task 3: Completed Before Period Inactive',
      createdById: fixture.emp1DeptAId,
      assigneeId: fixture.emp1DeptAId,
      departmentId: dept25.id,
      status: TaskStatus.COMPLETED,
    });
    await fixture.prisma.task.update({
      where: { id: task3.id },
      data: { createdAt: new Date('2026-11-01T00:00:00.000Z') },
    });
    await fixture.prisma.taskStatusHistory.create({
      data: {
        taskId: task3.id,
        previousStatus: TaskStatus.IN_REVIEW,
        newStatus: TaskStatus.COMPLETED,
        changedById: fixture.superAdminId,
        createdAt: new Date('2026-11-10T10:00:00.000Z'),
      },
    });

    // Task 4: Created in period (Nov 22), CANCELLED in period (Nov 23) -> Strictly EXCLUDED
    const task4 = await fixture.createTestTaskDirect({
      title: 'Task 4: Cancelled Task',
      createdById: fixture.emp1DeptAId,
      assigneeId: fixture.emp1DeptAId,
      departmentId: dept25.id,
      status: TaskStatus.CANCELLED,
    });
    await fixture.prisma.task.update({
      where: { id: task4.id },
      data: { createdAt: new Date('2026-11-22T08:00:00.000Z') },
    });
    await fixture.prisma.taskStatusHistory.create({
      data: {
        taskId: task4.id,
        previousStatus: TaskStatus.TODO,
        newStatus: TaskStatus.CANCELLED,
        changedById: fixture.superAdminId,
        createdAt: new Date('2026-11-23T10:00:00.000Z'),
      },
    });

    // Task 5: Reopened & Completed multiple times in period -> Counted ONCE in Numerator & Denominator
    const task5 = await fixture.createTestTaskDirect({
      title: 'Task 5: Multi Completed In Period',
      createdById: fixture.emp1DeptAId,
      assigneeId: fixture.emp1DeptAId,
      departmentId: dept25.id,
      status: TaskStatus.COMPLETED,
    });
    await fixture.prisma.task.update({
      where: { id: task5.id },
      data: { createdAt: new Date('2026-11-21T08:00:00.000Z') },
    });
    // Completion 1 on Nov 22
    await fixture.prisma.taskStatusHistory.create({
      data: {
        taskId: task5.id,
        previousStatus: TaskStatus.IN_REVIEW,
        newStatus: TaskStatus.COMPLETED,
        changedById: fixture.superAdminId,
        createdAt: new Date('2026-11-22T10:00:00.000Z'),
      },
    });
    // Reopening on Nov 23
    await fixture.prisma.taskStatusHistory.create({
      data: {
        taskId: task5.id,
        previousStatus: TaskStatus.COMPLETED,
        newStatus: TaskStatus.REOPENED,
        changedById: fixture.superAdminId,
        createdAt: new Date('2026-11-23T10:00:00.000Z'),
      },
    });
    // Completion 2 on Nov 24
    await fixture.prisma.taskStatusHistory.create({
      data: {
        taskId: task5.id,
        previousStatus: TaskStatus.IN_REVIEW,
        newStatus: TaskStatus.COMPLETED,
        changedById: fixture.superAdminId,
        createdAt: new Date('2026-11-24T10:00:00.000Z'),
      },
    });

    // Query task summary report for historical period 2026-11-21 to 2026-11-25 with Super Admin
    const res = await request(fixture.app.getHttpServer())
      .get(
        `/api/tasks/reports/summary?departmentId=${dept25.id}&startDate=2026-11-21&endDate=2026-11-25`,
      )
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    const data = res.body.data;

    // Numerator: Task 1 + Task 5 (distinct) = 2
    expect(data.completedTasks).toBe(2);

    // Denominator: Task 1 (active/completed) + Task 2 (created/due) + Task 5 (created/completed) = 3
    // Cancelled Task 4 is excluded; pre-period inactive Task 3 is excluded.
    // Completion % = (2 / 3) * 100 = 66.67%
    expect(data.completionPercentage).toBe(66.67);

    // Clean up test tasks and department
    await fixture.prisma.taskStatusHistory.deleteMany({
      where: { taskId: { in: [task1.id, task2.id, task3.id, task4.id, task5.id] } },
    });
    await fixture.prisma.task.deleteMany({
      where: { id: { in: [task1.id, task2.id, task3.id, task4.id, task5.id] } },
    });
    await fixture.prisma.department.delete({ where: { id: dept25.id } });
  });
}
