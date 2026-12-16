import request from 'supertest';
import { TaskPriority, TaskStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerTaskFieldUpdatesStatusHistory(fixture: Fixture) {
  describe('4. Task Field Updates & Status History', () => {
    let updateTaskId: string;

    beforeAll(async () => {
      const t = await fixture.createTestTaskDirect({
        title: 'Initial Update Title',
        description: 'Desc',
        createdById: fixture.adminDeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.TODO,
        progress: 0,
        startDate: new Date(),
      });
      updateTaskId = t.id;
    });

    it('PATCH /api/tasks/:id should update fields and record TaskStatusHistory on status change', async () => {
      const res = await request(fixture.app.getHttpServer())
        .patch(`/api/tasks/${updateTaskId}`)
        .set('Authorization', `Bearer ${fixture.adminDeptAToken}`)
        .send({
          title: 'Revised Task Title',
          priority: TaskPriority.URGENT,
          status: TaskStatus.IN_PROGRESS,
          progress: 50,
          statusComment: 'Sprint 2 in-progress transition',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toBe('Revised Task Title');
      expect(res.body.data.priority).toBe(TaskPriority.URGENT);
      expect(res.body.data.status).toBe(TaskStatus.IN_PROGRESS);
      expect(res.body.data.progress).toBe(50);

      // Verify status history was recorded in DB
      const history = await fixture.prisma.taskStatusHistory.findFirst({
        where: { taskId: updateTaskId, newStatus: TaskStatus.IN_PROGRESS },
      });
      expect(history).toBeDefined();
      expect(history?.previousStatus).toBe(TaskStatus.TODO);
      expect(history?.comment).toBe('Sprint 2 in-progress transition');
      expect(history?.changedById).toBe(fixture.adminDeptAId);
    });

    it('should transition through all approved TaskStatus values and record history', async () => {
      const remainingStatuses: TaskStatus[] = [
        TaskStatus.ON_HOLD,
        TaskStatus.IN_REVIEW,
        TaskStatus.REOPENED,
        TaskStatus.IN_REVIEW,
        TaskStatus.COMPLETED,
        TaskStatus.CANCELLED,
      ];

      let prevStatus: TaskStatus = TaskStatus.IN_PROGRESS;

      for (const nextStatus of remainingStatuses) {
        const res = await request(fixture.app.getHttpServer())
          .patch(`/api/tasks/${updateTaskId}`)
          .set('Authorization', `Bearer ${fixture.adminDeptAToken}`)
          .send({
            status: nextStatus,
            statusComment: `Transitioning ${prevStatus} -> ${nextStatus}`,
          })
          .expect(200);

        expect(res.body.success).toBe(true);
        expect(res.body.data.status).toBe(nextStatus);

        const hist = await fixture.prisma.taskStatusHistory.findFirst({
          where: {
            taskId: updateTaskId,
            previousStatus: prevStatus,
            newStatus: nextStatus,
          },
          orderBy: { createdAt: 'desc' },
        });
        expect(hist).toBeDefined();
        expect(hist?.comment).toBe(`Transitioning ${prevStatus} -> ${nextStatus}`);

        prevStatus = nextStatus;
      }
    });
  });
}
