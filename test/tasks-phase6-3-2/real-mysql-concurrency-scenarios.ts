import request from 'supertest';
import { TaskPriority } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerRealMysqlConcurrencyScenarios(fixture: Fixture) {
  describe('7. Real MySQL Concurrency Scenarios', () => {
    it('Concurrency Scenario 1: 10 concurrent task creations generate 10 unique, non-colliding task codes', async () => {
      const creationPromises = Array.from({ length: 10 }, (_, i) =>
        request(fixture.app.getHttpServer())
          .post('/api/tasks')
          .set('Authorization', `Bearer ${fixture.superAdminToken}`)
          .send({
            title: `Concurrent Task ${i + 1}`,
            description: `Testing atomic task code sequence generation under race conditions (${i + 1})`,
            priority: TaskPriority.MEDIUM,
          }),
      );

      const responses = await Promise.all(creationPromises);

      for (const res of responses) {
        expect(res.status).toBe(201);
        expect(res.body.success).toBe(true);
        fixture.createdTaskIds.push(res.body.data.id);
      }

      const taskCodes = responses.map((r) => r.body.data.taskCode);
      const uniqueCodes = new Set(taskCodes);

      // All 10 codes must be strictly unique! Zero duplicates.
      expect(uniqueCodes.size).toBe(10);
      for (const code of taskCodes) {
        expect(code).toMatch(/^TASK\d{3,}$/);
      }
    });

    it('Concurrency Scenario 2: Concurrent reassignments of the same task serialize cleanly with Tier 1 user locks', async () => {
      // Create a test task
      const targetTask = await fixture.createTestTaskDirect({
        title: 'Race Condition Reassignment Task',
        description: 'Testing closed verification loop under concurrent reassignments',
        createdById: fixture.adminDeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        startDate: new Date(),
      });

      // Fire 4 concurrent reassignment requests simultaneously
      const targetAssignees = [fixture.emp2DeptAId, fixture.emp3DeptBId, fixture.emp1DeptAId, fixture.emp2DeptAId];
      const reassignPromises = targetAssignees.map((assigneeId, idx) =>
        request(fixture.app.getHttpServer())
          .patch(`/api/tasks/${targetTask.id}/assign`)
          .set('Authorization', `Bearer ${fixture.superAdminToken}`)
          .send({
            assigneeId,
            reason: `Concurrent reassign attempt ${idx + 1}`,
          }),
      );

      const responses = await Promise.all(reassignPromises);

      // Every response must be either 200 OK (serialized success) or 409 Conflict (handled retry exhaustion)
      // Zero 500 internal server errors or corrupted DB states!
      for (const res of responses) {
        expect([200, 409]).toContain(res.status);
      }

      // Check persisted state in MySQL: exactly one assignee must be set
      const finalTask = await fixture.prisma.task.findUniqueOrThrow({
        where: { id: targetTask.id },
      });
      expect(finalTask.assigneeId).not.toBeNull();

      // Check assignment history: every successful update has a corresponding history entry
      const successCount = responses.filter((r) => r.status === 200).length;
      const historyCount = await fixture.prisma.taskAssignmentHistory.count({
        where: { taskId: targetTask.id },
      });
      expect(historyCount).toBe(successCount);
    });
  });
}
