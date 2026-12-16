import request from 'supertest';

import type { Fixture } from './fixture';

export function registerUserCreationLifecycle(fixture: Fixture) {
  describe('3. User Creation Lifecycle', () => {
    it('POST /api/users should atomically create an EMPLOYEE with profile and assignments', async () => {
      const uniqueSuffix = Date.now();
      const payload = {
        userType: 'EMPLOYEE',
        name: 'E2E Test Employee',
        email: `e2e_emp_${uniqueSuffix}@slashinfotech.com`,
        phone: `+9198${String(uniqueSuffix).slice(-8)}`,
        roles: ['DEVELOPER'],
        departments: ['DEVELOPMENT'],
        profile: {
          designation: 'Senior Backend Engineer',
          employmentType: 'FULL_TIME',
          notes: 'Created via automated E2E test suite',
        },
      };

      const res = await request(fixture.app.getHttpServer())
        .post('/api/users')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send(payload)
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.userCode).toMatch(/^EMP\d{3,}$/);
      expect(res.body.data.name).toBe(payload.name);
      expect(res.body.data.email).toBe(payload.email);
      expect(res.body.data.profile.designation).toBe(payload.profile.designation);

      fixture.createdEmployeeId = res.body.data.id;
    });

    it('POST /api/users should reject duplicate email with 409 Conflict', async () => {
      const existingUser = await fixture.prisma.user.findUnique({ where: { id: fixture.createdEmployeeId } });
      const payload = {
        userType: 'EMPLOYEE',
        name: 'Duplicate Email Test',
        email: existingUser!.email,
        profile: { designation: 'Dev' },
      };

      const res = await request(fixture.app.getHttpServer())
        .post('/api/users')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send(payload)
        .expect(409);

      expect(res.body.success).toBe(false);
    });

    it('POST /api/users should forbid creating SUPER_ADMIN via ordinary creation', async () => {
      const payload = {
        userType: 'SUPER_ADMIN',
        name: 'Illegal SA',
        email: 'illegal_sa@slash.com',
      };

      const res = await request(fixture.app.getHttpServer())
        .post('/api/users')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send(payload)
        .expect(400);

      expect(res.body.success).toBe(false);
    });
  });
}
