import request from 'supertest';
import { TaskStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerTaskStatusTransitionMachine(fixture: Fixture) {
  describe('1. Task Status Transition Machine', () => {
    it('Scenario 1: Employee transitions task from TODO to IN_PROGRESS via PATCH /api/tasks/:id', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Status Transition Test 1',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.TODO,
      });

      const res = await request(fixture.app.getHttpServer())
        .patch(`/api/tasks/${task.id}`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ status: TaskStatus.IN_PROGRESS })
        .expect(200);

      expect(res.body.data.status).toBe(TaskStatus.IN_PROGRESS);

      const dbTask = await fixture.prisma.task.findUniqueOrThrow({ where: { id: task.id } });
      expect(dbTask.status).toBe(TaskStatus.IN_PROGRESS);
    });

    it('Scenario 2: Employee attempting invalid transition TODO -> ON_HOLD is rejected (400 Bad Request)', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Status Transition Test 2',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.TODO,
      });

      const res = await request(fixture.app.getHttpServer())
        .patch(`/api/tasks/${task.id}`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ status: TaskStatus.ON_HOLD })
        .expect(400);

      expect(res.body.message).toContain('Cannot transition task from TODO directly to ON_HOLD');
    });

    it('Scenario 3: Employee transitioning IN_PROGRESS -> ON_HOLD succeeds', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Status Transition Test 3',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.IN_PROGRESS,
      });

      const res = await request(fixture.app.getHttpServer())
        .patch(`/api/tasks/${task.id}`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ status: TaskStatus.ON_HOLD })
        .expect(200);

      expect(res.body.data.status).toBe(TaskStatus.ON_HOLD);
    });

    it('Scenario 4: Employee transitioning ON_HOLD -> IN_PROGRESS succeeds', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Status Transition Test 4',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.ON_HOLD,
      });

      const res = await request(fixture.app.getHttpServer())
        .patch(`/api/tasks/${task.id}`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ status: TaskStatus.IN_PROGRESS })
        .expect(200);

      expect(res.body.data.status).toBe(TaskStatus.IN_PROGRESS);
    });

    it('Scenario 5: Employee directly attempting IN_PROGRESS -> COMPLETED is rejected (403 Forbidden)', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Status Transition Test 5',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.IN_PROGRESS,
      });

      const res = await request(fixture.app.getHttpServer())
        .patch(`/api/tasks/${task.id}`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ status: TaskStatus.COMPLETED })
        .expect(403);

      expect(res.body.message).toContain('Employees cannot directly complete tasks without submission');
    });

    it('Scenario 6: Transitioning task to CANCELLED explicitly via POST /api/tasks/:id/cancel succeeds and records audit', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Status Transition Test 6',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.IN_PROGRESS,
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${task.id}/cancel`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ reason: 'Project scope discontinued' })
        .expect(200);

      expect(res.body.data.status).toBe(TaskStatus.CANCELLED);

      const history = await fixture.prisma.taskStatusHistory.findFirst({
        where: { taskId: task.id, newStatus: TaskStatus.CANCELLED },
      });
      expect(history).not.toBeNull();
      expect(history?.comment).toBe('Project scope discontinued');
    });

    it('Scenario 7: Attempting to modify a cancelled task is rejected (400 Bad Request)', async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Status Transition Test 7',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.CANCELLED,
      });

      const res = await request(fixture.app.getHttpServer())
        .patch(`/api/tasks/${task.id}`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({ status: TaskStatus.IN_PROGRESS })
        .expect(400);

      expect(res.body.message).toContain('Cannot modify or transition a cancelled task');
    });
  });
}
