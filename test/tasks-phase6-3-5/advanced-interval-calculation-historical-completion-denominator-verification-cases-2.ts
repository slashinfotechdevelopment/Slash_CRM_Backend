import request from 'supertest';
import { TaskTimerStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerAdvancedIntervalCalculationHistoricalCompletionDenominatorVerificationCases2(fixture: Fixture) {
  it('Scenario 23: Multiple entries on one local date aggregate cleanly with accurate sessionCount and task breakdown', async () => {
    const taskA = await fixture.createTestTaskDirect({
      title: 'Multi Entry Task A',
      createdById: fixture.emp1DeptAId,
      assigneeId: fixture.emp1DeptAId,
      departmentId: fixture.deptAId,
    });
    const taskB = await fixture.createTestTaskDirect({
      title: 'Multi Entry Task B',
      createdById: fixture.emp1DeptAId,
      assigneeId: fixture.emp1DeptAId,
      departmentId: fixture.deptAId,
    });

    // Date: 2026-11-15. In IST:
    // Entry 1: Task A 09:00 - 11:00 IST (03:30 - 05:30 UTC) = 7200s
    // Entry 2: Task B 12:00 - 14:00 IST (06:30 - 08:30 UTC) = 7200s
    // Entry 3: Task A 15:00 - 17:00 IST (09:30 - 11:30 UTC) = 7200s
    await fixture.prisma.taskTimeEntry.createMany({
      data: [
        {
          taskId: taskA.id,
          userId: fixture.emp1DeptAId,
          workDate: new Date('2026-11-15T00:00:00.000Z'),
          startedAt: new Date('2026-11-15T03:30:00.000Z'),
          endedAt: new Date('2026-11-15T05:30:00.000Z'),
          durationSeconds: 7200,
          status: TaskTimerStatus.STOPPED,
        },
        {
          taskId: taskB.id,
          userId: fixture.emp1DeptAId,
          workDate: new Date('2026-11-15T00:00:00.000Z'),
          startedAt: new Date('2026-11-15T06:30:00.000Z'),
          endedAt: new Date('2026-11-15T08:30:00.000Z'),
          durationSeconds: 7200,
          status: TaskTimerStatus.STOPPED,
        },
        {
          taskId: taskA.id,
          userId: fixture.emp1DeptAId,
          workDate: new Date('2026-11-15T00:00:00.000Z'),
          startedAt: new Date('2026-11-15T09:30:00.000Z'),
          endedAt: new Date('2026-11-15T11:30:00.000Z'),
          durationSeconds: 7200,
          status: TaskTimerStatus.STOPPED,
        },
      ],
    });

    const res = await request(fixture.app.getHttpServer())
      .get(
        `/api/tasks/reports/working-hours?employeeId=${fixture.emp1DeptAId}&startDate=2026-11-15&endDate=2026-11-15`,
      )
      .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.length).toBe(1);

    const dayReport = res.body.data[0];
    expect(dayReport.workDate).toBe('2026-11-15');
    expect(dayReport.sessionCount).toBe(3);
    expect(dayReport.totalWorkingSeconds).toBe(21600); // 6.00 hours
    expect(dayReport.totalWorkingHours).toBe(6);

    // Verify tasks breakdown: Task A has 14400s (4h), Task B has 7200s (2h)
    expect(dayReport.tasks.length).toBe(2);
    const rTaskA = dayReport.tasks.find((t: any) => t.taskId === taskA.id);
    const rTaskB = dayReport.tasks.find((t: any) => t.taskId === taskB.id);

    expect(rTaskA.durationSeconds).toBe(14400);
    expect(rTaskA.durationHours).toBe(4);
    expect(rTaskB.durationSeconds).toBe(7200);
    expect(rTaskB.durationHours).toBe(2);
  });

  it('Scenario 24: Date-range boundary overlap includes segment within requested range and excludes prior day portion', async () => {
    const task = await fixture.createTestTaskDirect({
      title: 'Boundary Overlap Task',
      createdById: fixture.emp1DeptAId,
      assigneeId: fixture.emp1DeptAId,
      departmentId: fixture.deptAId,
    });

    // Entry starts Nov 19 23:00 IST (17:30 UTC) and ends Nov 20 02:00 IST (20:30 UTC) = 10,800s
    await fixture.prisma.taskTimeEntry.create({
      data: {
        taskId: task.id,
        userId: fixture.emp1DeptAId,
        workDate: new Date('2026-11-19T00:00:00.000Z'),
        startedAt: new Date('2026-11-19T17:30:00.000Z'),
        endedAt: new Date('2026-11-19T20:30:00.000Z'),
        durationSeconds: 10800,
        status: TaskTimerStatus.STOPPED,
      },
    });

    // Query ONLY for Nov 20 (startDate=2026-11-20 & endDate=2026-11-20)
    const res = await request(fixture.app.getHttpServer())
      .get(
        `/api/tasks/reports/working-hours?employeeId=${fixture.emp1DeptAId}&startDate=2026-11-20&endDate=2026-11-20`,
      )
      .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.length).toBe(1);

    const dayReport = res.body.data[0];
    expect(dayReport.workDate).toBe('2026-11-20');
    // Exactly 7200s (2 hours) on Nov 20; the 3600s on Nov 19 is outside the requested range
    expect(dayReport.totalWorkingSeconds).toBe(7200);
    expect(dayReport.totalWorkingHours).toBe(2);
  });
}
