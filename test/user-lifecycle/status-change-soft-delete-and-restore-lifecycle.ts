import request from 'supertest';

import type { Fixture } from './fixture';

export function registerStatusChangeSoftDeleteAndRestoreLifecycle(fixture: Fixture) {
  describe('6. Status Change, Soft Delete, and Restore Lifecycle', () => {
    it('PATCH /api/users/:id/status should deactivate user and revoke sessions', async () => {
      // Create active session for created user
      await fixture.prisma.userSession.create({
        data: {
          userId: fixture.createdEmployeeId,
          refreshTokenHash: 'hash_' + Date.now(),
          status: 'ACTIVE',
          expiresAt: new Date(Date.now() + 60000),
        },
      });

      const res = await request(fixture.app.getHttpServer())
        .patch(`/api/users/${fixture.createdEmployeeId}/status`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({ status: 'INACTIVE', reason: 'Testing deactivation' })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('INACTIVE');

      const activeSessions = await fixture.prisma.userSession.count({
        where: { userId: fixture.createdEmployeeId, status: 'ACTIVE' },
      });
      expect(activeSessions).toBe(0);
    });

    it('DELETE /api/users/:id should soft delete user', async () => {
      const res = await request(fixture.app.getHttpServer())
        .delete(`/api/users/${fixture.createdEmployeeId}`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);

      const deleted = await fixture.prisma.user.findUnique({
        where: { id: fixture.createdEmployeeId },
      });
      expect(deleted!.deletedAt).not.toBeNull();
    });

    it('PATCH /api/users/:id/restore should restore user to ACTIVE status', async () => {
      const res = await request(fixture.app.getHttpServer())
        .patch(`/api/users/${fixture.createdEmployeeId}/restore`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('ACTIVE');

      const restored = await fixture.prisma.user.findUnique({
        where: { id: fixture.createdEmployeeId },
      });
      expect(restored!.deletedAt).toBeNull();
    });
  });
}
