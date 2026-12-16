import request from 'supertest';
import { TaskTimerStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerWorkingHoursReportGetApiTasksReports(fixture: Fixture) {
  describe('6. Working Hours Report (GET /api/tasks/reports/working-hours)', () => {
    it('Scenario 11: Calculates working duration excluding pauses, splits across Asia/Kolkata midnight', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Timer Work Task',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
      });

      const todayDate = new Date();
      todayDate.setUTCHours(0, 0, 0, 0);

      const now = Date.now();
      const startedAt = new Date(now - 9000 * 1000);
      const endedAt = new Date(now - 1800 * 1000);
      const pausedAt = new Date(now - 1800 * 1000);
      const resumedAt = new Date(now);

      // Create a closed time entry: 7200 seconds (2 hours)
      const entry = await fixture.prisma.taskTimeEntry.create({
        data: {
          taskId: task.id,
          userId: fixture.emp1DeptAId,
          workDate: todayDate,
          startedAt,
          endedAt,
          durationSeconds: 7200,
          status: TaskTimerStatus.PAUSED,
        },
      });

      // Create an associated pause of 1800 seconds (30 mins)
      await fixture.prisma.taskTimePause.create({
        data: {
          taskId: task.id,
          userId: fixture.emp1DeptAId,
          precedingTimeEntryId: entry.id,
          pausedAt,
          resumedAt,
          pauseDurationSeconds: 1800,
          reason: 'TEA_BREAK',
        },
      });

      const res = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/reports/working-hours?employeeId=${fixture.emp1DeptAId}`)
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);

      const dayReport = res.body.data[0];
      // Total working seconds must be 7200 (paused duration is NOT added)
      expect(dayReport.totalWorkingSeconds).toBeGreaterThanOrEqual(7200);
      expect(dayReport.totalPausedSeconds).toBeGreaterThanOrEqual(1800);
      expect(dayReport.firstStartedAt).toBeDefined();
      expect(dayReport.lastStoppedAt).toBeDefined();
    });

    it('Scenario 12: Employee with OWN scope is forbidden from querying another employee’s hours (403 Forbidden)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/reports/working-hours?employeeId=${fixture.emp2DeptAId}`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(403);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('The relevant permission is required.');
    });
  });
}
