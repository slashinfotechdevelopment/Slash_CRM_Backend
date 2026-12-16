import request from 'supertest';
import { DataScope, PermissionEffect } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerTasksViewOwnPermissionAccessConsistency(fixture: Fixture) {
  describe('9. tasks.view OWN scope and explicit denial', () => {
    let viewOwnEmpId: string;
    let viewOwnEmpToken: string;
    let viewOwnTaskId: string;

    beforeAll(async () => {
      const empOnly = await fixture.createTestUser('VIEW_OWN_ONLY', 'EMPLOYEE', fixture.deptAId, 'DEVELOPER');
      viewOwnEmpId = empOnly.user.id;
      viewOwnEmpToken = empOnly.token;

      const viewPermission = await fixture.prisma.permission.findUniqueOrThrow({ where: { code: 'tasks.view' } });
      await fixture.prisma.userPermission.create({
        data: {
          userId: viewOwnEmpId,
          permissionId: viewPermission.id,
          effect: PermissionEffect.ALLOW,
          dataScope: DataScope.OWN,
        },
      });

      // Create a task owned by viewOwnEmp
      const t = await fixture.createTestTaskDirect({
        title: 'Own Task for View-Own Only Employee',
        createdById: viewOwnEmpId,
        assigneeId: viewOwnEmpId,
        departmentId: fixture.deptAId,
      });
      viewOwnTaskId = t.id;
    });

    it('employee with tasks.view OWN scope can access their own task via GET /api/tasks/:id', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${viewOwnTaskId}`)
        .set('Authorization', `Bearer ${viewOwnEmpToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(viewOwnTaskId);
    });

    it('employee with tasks.view OWN scope cannot access another user’s task via GET /api/tasks/:id', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${fixture.emp1TaskId}`)
        .set('Authorization', `Bearer ${viewOwnEmpToken}`)
        .expect(404);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Task not found');
    });

    it('denies the owned task once a direct DENY supersedes the role grant', async () => {
      const permission = await fixture.prisma.permission.findUniqueOrThrow({ where: { code: 'tasks.view' } });
      await fixture.prisma.userPermission.update({
        where: { userId_permissionId: { userId: viewOwnEmpId, permissionId: permission.id } },
        data: { effect: PermissionEffect.DENY, dataScope: null },
      });
      await request(fixture.app.getHttpServer())
        .get('/api/tasks/' + viewOwnTaskId)
        .set('Authorization', 'Bearer ' + viewOwnEmpToken)
        .expect(403);
    });
  });
}
