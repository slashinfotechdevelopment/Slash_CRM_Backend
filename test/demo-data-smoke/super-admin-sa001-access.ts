import request from 'supertest';

import type { Fixture } from './fixture';

export function registerSuperAdminSa001Access(fixture: Fixture) {
  describe('Super Admin (SA001) Access', () => {
    let token: string;

    beforeAll(async () => {
      const res = await fixture.getAuthTokenForUserCode('SA001');
      token = res.token;
    });

    it('should retrieve own profile with SUPER_ADMIN privileges via /api/auth/me', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.userCode).toBe('SA001');
      expect(res.body.data.email).toBe('sa001@example.invalid');
      expect(res.body.data.userType.code).toBe('SUPER_ADMIN');
    });

    it('should retrieve all active users across all types and departments via /api/users', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/users?status=ACTIVE&limit=100')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      const count = await fixture.prisma.user.count({ where: { status: 'ACTIVE', deletedAt: null } });
      expect(res.body.data.pagination.total).toBe(count);
      expect(res.body.data.items.length).toBe(count);
    });

    it('should list all tasks across the company via /api/tasks', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/tasks?limit=100')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      const count = await fixture.prisma.task.count({ where: { deletedAt: null } });
      expect(res.body.meta.total).toBe(count);
      expect(res.body.data.length).toBe(count);
      expect(res.body.data.map((task: { taskCode: string }) => task.taskCode)).toEqual(expect.arrayContaining([
        fixture.demoData!.developerTaskCode, fixture.demoData!.hrTaskCode,
      ]));
    });

    it('should list all system roles via /api/roles', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/roles')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.pagination.total).toBe(8);
      expect(res.body.data.items.length).toBe(8);
    });
  });
}
