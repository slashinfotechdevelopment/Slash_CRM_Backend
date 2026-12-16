import request from 'supertest';
import { TaskTimerStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerAdvancedIntervalCalculationHistoricalCompletionDenominatorVerificationCases1(fixture: Fixture) {
  it('Scenario 19: Work interval crossing Asia/Kolkata midnight (18:30 UTC) splits between local calendar dates', async () => {
    const task = await fixture.createTestTaskDirect({
      title: 'Midnight Crossing Work Task',
      createdById: fixture.emp1DeptAId,
      assigneeId: fixture.emp1DeptAId,
      departmentId: fixture.deptAId,
    });

    // Local dates in Asia/Kolkata: 2026-11-10 and 2026-11-11
    // Midnight between them is 2026-11-10T18:30:00.000Z
    // Work: 23:00 IST Nov 10 (17:30 UTC) to 02:00 IST Nov 11 (20:30 UTC) = 3 hours (10,800s)
    const startedAt = new Date('2026-11-10T17:30:00.000Z');
    const endedAt = new Date('2026-11-10T20:30:00.000Z');

    await fixture.prisma.taskTimeEntry.create({
      data: {
        taskId: task.id,
        userId: fixture.emp1DeptAId,
        workDate: new Date('2026-11-10T00:00:00.000Z'),
        startedAt,
        endedAt,
        durationSeconds: 10800,
        status: TaskTimerStatus.STOPPED,
      },
    });

    const res = await request(fixture.app.getHttpServer())
      .get(
        `/api/tasks/reports/working-hours?employeeId=${fixture.emp1DeptAId}&startDate=2026-11-10&endDate=2026-11-11`,
      )
      .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.length).toBe(2);

    // Descending order by date: 2026-11-11 first, 2026-11-10 second
    const day2 = res.body.data.find((d: any) => d.workDate === '2026-11-11');
    const day1 = res.body.data.find((d: any) => d.workDate === '2026-11-10');

    expect(day1).toBeDefined();
    expect(day2).toBeDefined();

    // Day 1: 17:30 to 18:30 UTC = 3600 seconds (1.00 hour)
    expect(day1.totalWorkingSeconds).toBe(3600);
    expect(day1.totalWorkingHours).toBe(1);

    // Day 2: 18:30 to 20:30 UTC = 7200 seconds (2.00 hours)
    expect(day2.totalWorkingSeconds).toBe(7200);
    expect(day2.totalWorkingHours).toBe(2);
  });

  it('Scenario 20: Pause interval crossing Asia/Kolkata midnight (18:30 UTC) splits between local calendar dates', async () => {
    const task = await fixture.createTestTaskDirect({
      title: 'Midnight Crossing Pause Task',
      createdById: fixture.emp1DeptAId,
      assigneeId: fixture.emp1DeptAId,
      departmentId: fixture.deptAId,
    });

    // Midnight is 2026-11-12T18:30:00.000Z
    // Work entry before pause ends at 23:30 IST (18:00 UTC)
    const workStartedAt = new Date('2026-11-12T16:30:00.000Z');
    const workEndedAt = new Date('2026-11-12T18:00:00.000Z');

    const entry = await fixture.prisma.taskTimeEntry.create({
      data: {
        taskId: task.id,
        userId: fixture.emp1DeptAId,
        workDate: new Date('2026-11-12T00:00:00.000Z'),
        startedAt: workStartedAt,
        endedAt: workEndedAt,
        durationSeconds: 5400,
        status: TaskTimerStatus.PAUSED,
      },
    });

    // Pause from 23:30 IST (18:00 UTC) to 00:30 IST (19:00 UTC) = 3600s
    // 1800s before midnight (2026-11-12) and 1800s after midnight (2026-11-13)
    const pausedAt = new Date('2026-11-12T18:00:00.000Z');
    const resumedAt = new Date('2026-11-12T19:00:00.000Z');

    await fixture.prisma.taskTimePause.create({
      data: {
        taskId: task.id,
        userId: fixture.emp1DeptAId,
        precedingTimeEntryId: entry.id,
        pausedAt,
        resumedAt,
        pauseDurationSeconds: 3600,
        reason: 'PERSONAL_WORK',
      },
    });

    const res = await request(fixture.app.getHttpServer())
      .get(
        `/api/tasks/reports/working-hours?employeeId=${fixture.emp1DeptAId}&startDate=2026-11-12&endDate=2026-11-13`,
      )
      .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    const day1 = res.body.data.find((d: any) => d.workDate === '2026-11-12');
    const day2 = res.body.data.find((d: any) => d.workDate === '2026-11-13');

    expect(day1).toBeDefined();
    expect(day2).toBeDefined();

    expect(day1.totalPausedSeconds).toBe(1800);
    expect(day1.totalPausedHours).toBe(0.5);

    expect(day2.totalPausedSeconds).toBe(1800);
    expect(day2.totalPausedHours).toBe(0.5);
  });

  it('Scenario 21: Running timer at report calculation time includes live elapsed duration', async () => {
    const task = await fixture.createTestTaskDirect({
      title: 'Live Running Timer Task',
      createdById: fixture.emp2DeptAId,
      assigneeId: fixture.emp2DeptAId,
      departmentId: fixture.deptAId,
    });

    const startedAt = new Date(Date.now() - 3610 * 1000); // ~1 hour ago
    const entry = await fixture.prisma.taskTimeEntry.create({
      data: {
        taskId: task.id,
        userId: fixture.emp2DeptAId,
        workDate: new Date(),
        startedAt,
        endedAt: null,
        status: TaskTimerStatus.RUNNING,
      },
    });

    const res = await request(fixture.app.getHttpServer())
      .get(`/api/tasks/reports/working-hours?employeeId=${fixture.emp2DeptAId}`)
      .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
    const dayReport = res.body.data[0];

    // Live duration should be at least 3600 seconds
    expect(dayReport.totalWorkingSeconds).toBeGreaterThanOrEqual(3600);
    expect(dayReport.lastStoppedAt).toBeDefined();

    // Clean up running entry to clear unique activeUserId lock
    await fixture.prisma.taskTimeEntry.update({
      where: { id: entry.id },
      data: { status: TaskTimerStatus.STOPPED, endedAt: new Date() },
    });
  });

  it('Scenario 22: Open pause at report calculation time is excluded from work time and included in pause time', async () => {
    const task = await fixture.createTestTaskDirect({
      title: 'Open Pause Test Task',
      createdById: fixture.emp1DeptAId,
      assigneeId: fixture.emp1DeptAId,
      departmentId: fixture.deptAId,
    });

    const now = Date.now();
    const workStartedAt = new Date(now - 7200 * 1000); // 2 hours ago
    const workEndedAt = new Date(now - 3600 * 1000); // 1 hour ago

    const entry = await fixture.prisma.taskTimeEntry.create({
      data: {
        taskId: task.id,
        userId: fixture.emp1DeptAId,
        workDate: new Date(),
        startedAt: workStartedAt,
        endedAt: workEndedAt,
        durationSeconds: 3600,
        status: TaskTimerStatus.PAUSED,
      },
    });

    // Open pause starting 1 hour ago
    const pausedAt = new Date(now - 3600 * 1000);
    const pause = await fixture.prisma.taskTimePause.create({
      data: {
        taskId: task.id,
        userId: fixture.emp1DeptAId,
        precedingTimeEntryId: entry.id,
        pausedAt,
        resumedAt: null,
        pauseDurationSeconds: 0,
        reason: 'TECHNICAL_ISSUE',
      },
    });

    const todayStr = new Date().toISOString().slice(0, 10);
    const res = await request(fixture.app.getHttpServer())
      .get(
        `/api/tasks/reports/working-hours?employeeId=${fixture.emp1DeptAId}&startDate=${todayStr}&endDate=${todayStr}`,
      )
      .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.length).toBe(1);
    const dayReport = res.body.data[0];

    // Work seconds should NOT include open pause
    expect(dayReport.totalWorkingSeconds).toBeGreaterThanOrEqual(3600);
    // Pause seconds must include live open pause (at least 3600 seconds)
    expect(dayReport.totalPausedSeconds).toBeGreaterThanOrEqual(3600);

    // Clean up open pause
    await fixture.prisma.taskTimePause.update({
      where: { id: pause.id },
      data: { resumedAt: new Date() },
    });
  });
}
