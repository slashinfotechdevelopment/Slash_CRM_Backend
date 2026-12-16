import request from 'supertest';
import { TaskPriority, TaskStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerTaskCreationAtomicTaskCodeGeneration(fixture: Fixture) {
  describe('1. Task Creation & Atomic Task Code Generation', () => {
    it('should allow an employee to create a self-assigned task (defaults to creator & creator department)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/tasks')
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({
          title: 'Employee self created task',
          description: 'Working on feature unit tests',
          priority: TaskPriority.HIGH,
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      const task = res.body.data;
      expect(task.id).toBeDefined();
      expect(task.taskCode).toMatch(/^TASK\d{3,}$/);
      expect(task.createdById).toBe(fixture.emp1DeptAId);
      expect(task.assigneeId).toBe(fixture.emp1DeptAId);
      expect(task.departmentId).toBe(fixture.deptAId);
      expect(task.status).toBe(TaskStatus.TODO);
      expect(task.progress).toBe(0);

      fixture.createdTaskIds.push(task.id);
    });

    it('should allow Super Admin to create a task assigned to an Employee in Dept B', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/tasks')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          title: 'Super Admin assigned task',
          description: 'Sales pipeline preparation for Q4',
          priority: TaskPriority.URGENT,
          assigneeId: fixture.emp3DeptBId,
          tags: ['sales', 'q4'],
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      const task = res.body.data;
      expect(task.assigneeId).toBe(fixture.emp3DeptBId);
      expect(task.departmentId).toBe(fixture.deptBId); // Derived from assignee's primary department
      expect(task.createdById).toBe(fixture.superAdminId);
      expect(task.tagMappings.length).toBe(2);

      fixture.createdTaskIds.push(task.id);
    });

    it('should reject task creation if dueDate is earlier than startDate', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/tasks')
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({
          title: 'Invalid dates task',
          description: 'Desc',
          startDate: '2026-11-20',
          dueDate: '2026-11-10',
        })
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('dueDate cannot be earlier than startDate');
    });

    it('should reject task creation by CLIENT users', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/tasks')
        .set('Authorization', `Bearer ${fixture.clientUserToken}`)
        .send({
          title: 'Client task attempt',
          description: 'Desc',
        })
        .expect(401);

      expect(res.body.success).toBe(false);
    });

    it('should reject an ordinary employee assigning a task to another employee without tasks.assign', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/tasks')
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({
          title: 'Unauthorized assignment',
          description: 'Desc',
          assigneeId: fixture.emp2DeptAId, // Attempting to assign to peer
        })
        .expect(403);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('permission to assign tasks to other employees');
    });
  });
}
