import { NotFoundException } from '@nestjs/common';
import { TaskStatus } from '../../generated/prisma/enums';
import { createTasksServiceFixture } from './utils/task-record-fixture.util';

describe('TasksService (Unit Tests)', () => {
  let services: Awaited<ReturnType<typeof createTasksServiceFixture>>['services'];
  let prismaMock: any;

  beforeEach(async () => {
    ({ services, prismaMock } = await createTasksServiceFixture());
  });

  describe('findMyTasks (OWN Scope Compliance)', () => {
    it('should query both assigned tasks and unassigned drafts created by the actor', async () => {
      prismaMock.task.findMany.mockResolvedValue([
        { id: 'task_assigned', assigneeId: 'emp_1', createdById: 'admin_1' },
        { id: 'task_draft', assigneeId: null, createdById: 'emp_1' },
      ]);
      prismaMock.task.count.mockResolvedValue(2);

      const res = await services.taskReadService.findMyTasks('emp_1', 'EMPLOYEE', {});
      expect(res.success).toBe(true);
      expect(res.data.length).toBe(2);

      expect(prismaMock.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: expect.arrayContaining([
              {
                deletedAt: null,
                OR: [
                  { assigneeId: 'emp_1' },
                  { createdById: 'emp_1', assigneeId: null },
                ],
              },
            ]),
          },
        }),
      );
    });
  });

  describe('Approved TaskStatus Transitions', () => {
    const statuses = [
      TaskStatus.TODO,
      TaskStatus.IN_PROGRESS,
      TaskStatus.ON_HOLD,
      TaskStatus.IN_REVIEW,
      TaskStatus.REOPENED,
      TaskStatus.COMPLETED,
      TaskStatus.CANCELLED,
    ];

    for (let i = 0; i < statuses.length - 1; i++) {
      const fromStatus = statuses[i];
      const toStatus = statuses[i + 1];

      it(`should successfully transition status from ${fromStatus} to ${toStatus}`, async () => {
        prismaMock.task.findFirst.mockResolvedValue({
          id: 'task_1',
          title: 'Task Lifecycle',
          status: fromStatus,
          deletedAt: null,
        });

        prismaMock.task.update.mockResolvedValue({
          id: 'task_1',
          status: toStatus,
        });

        prismaMock.task.findUniqueOrThrow.mockResolvedValue({
          id: 'task_1',
          status: toStatus,
        });

        await services.taskRecordWriteService.updateTask('task_1', 'admin_1', 'EMPLOYEE', {
          status: toStatus,
          statusComment: `Transitioning ${fromStatus} -> ${toStatus}`,
        });

        expect(prismaMock.taskStatusHistory.create).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              taskId: 'task_1',
              previousStatus: fromStatus,
              newStatus: toStatus,
            }),
          }),
        );
      });
    }
  });

  describe('reassignTask (Visibility Enforcement)', () => {
    it('should reject reassignment if task is not found or outside actor visibility', async () => {
      // Permission check passes
      prismaMock.userPermission.findFirst.mockResolvedValue({ effect: 'ALLOW' });

      // findFirst returns null because task is outside scope
      prismaMock.task.findFirst.mockResolvedValue(null);

      await expect(
        services.taskAssignmentService.reassignTask('task_outside_scope', 'admin_1', 'EMPLOYEE', {
          assigneeId: 'emp_2',
          reason: 'Attempted reassignment outside department',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
