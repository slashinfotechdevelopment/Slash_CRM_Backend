import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { DataScope, RecordStatus } from '../../generated/prisma/enums';
import { createUsersServiceFixture, allowScope } from './utils/user-test-fixture.util';

describe('UsersService - Stage 1 & Stage 2', () => {
  let services: Awaited<ReturnType<typeof createUsersServiceFixture>>['services'];
  let prisma: any;

  beforeEach(async () => {
    ({ services, prisma } = await createUsersServiceFixture());
  });

  // ==========================================
  // STAGE 2: LISTING & DATA SCOPE TESTS
  // ==========================================
  describe('findAll - Listing & Data Scope', () => {
    it('should allow Super Admin to list users without restricting super admins', async () => {
      prisma.user.count.mockResolvedValue(2);
      prisma.user.findMany.mockResolvedValue([
        {
          id: 'u1',
          userCode: 'SA001',
          name: 'Super Admin',
          email: 'sa@example.com',
          phone: null,
          userType: { code: 'SUPER_ADMIN', name: 'Super Admin' },
          status: 'ACTIVE',
          emailVerifiedAt: new Date(),
          profileMedia: null,
          userRoles: [],
          departments: [],
          createdAt: new Date(),
        },
      ]);

      const result = await services.userReadService.findAll(
        { page: 1, limit: 10 },
        'sa-id',
        'SUPER_ADMIN',
      );

      expect(result.items).toHaveLength(1);
      expect(result.pagination.total).toBe(2);
      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              { deletedAt: null, authenticationRetiredAt: null },
            ],
          },
        }),
      );
    });

    it('should enforce that Admin queries exclude SUPER_ADMIN accounts in database where condition', async () => {
      allowScope(prisma, 'users.view');
      prisma.user.count.mockResolvedValue(1);
      prisma.user.findMany.mockResolvedValue([
        {
          id: 'u-emp',
          userCode: 'EMP001',
          name: 'Employee One',
          email: 'emp@example.com',
          phone: null,
          userType: { code: 'EMPLOYEE', name: 'Employee' },
          status: 'ACTIVE',
          emailVerifiedAt: null,
          profileMedia: null,
          userRoles: [],
          departments: [],
          createdAt: new Date(),
        },
      ]);

      await services.userReadService.findAll({ page: 1, limit: 10 }, 'admin-id', 'EMPLOYEE');

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: expect.arrayContaining([
              expect.objectContaining({
                userType: { code: 'EMPLOYEE' },
                authenticationRetiredAt: null,
              }),
            ]),
          },
        }),
      );
    });

    it('should resolve data scope per specific permission (e.g. leads.view = ALL vs users.view = OWN without combining)', async () => {
      // User has a role that has leads.view with ALL, but users.view with OWN
      prisma.userRole.findMany.mockImplementation(({ include }: any) => {
        const permCode =
          include?.role?.include?.permissions?.where?.permission?.code;
        return Promise.resolve([
          {
            role: {
              permissions: [
                {
                  permission: {
                    code: 'leads.view',
                    status: RecordStatus.ACTIVE,
                  },
                  dataScope: DataScope.ALL,
                },
                {
                  permission: {
                    code: 'users.view',
                    status: RecordStatus.ACTIVE,
                  },
                  dataScope: DataScope.OWN,
                },
              ].filter((p) => p.permission.code === permCode),
            },
          },
        ]);
      });

      const leadsScope = await services.userScopeService.resolveActorDataScope(
        'emp-id',
        'EMPLOYEE',
        'leads.view',
      );
      const usersScope = await services.userScopeService.resolveActorDataScope(
        'emp-id',
        'EMPLOYEE',
        'users.view',
      );

      expect(leadsScope).toBe(DataScope.ALL);
      expect(usersScope).toBe(DataScope.OWN);
    });

    it('should enforce ASSIGNED data scope semantics (reporting subordinates + self)', async () => {
      // User with ASSIGNED scope for users.view
      prisma.userRole.findMany.mockResolvedValue([
        {
          role: {
            permissions: [
              {
                permission: { code: 'users.view', status: RecordStatus.ACTIVE },
                dataScope: DataScope.ASSIGNED,
              },
            ],
          },
        },
      ]);

      prisma.user.count.mockResolvedValue(1);
      prisma.user.findMany.mockResolvedValue([]);

      await services.userReadService.findAll({}, 'manager-id', 'EMPLOYEE');

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: expect.arrayContaining([
              expect.objectContaining({
                OR: [
                  { id: 'manager-id' },
                  { employeeProfile: { reportingToId: 'manager-id' } },
                ],
              }),
            ]),
          },
        }),
      );
    });

    it('should reject legacy CLIENT listing even if granted users.view', async () => {
      allowScope(prisma, 'users.view');
      await expect(services.userReadService.findAll({}, 'client-123', 'CLIENT')).rejects.toThrow(ForbiddenException);
      expect(prisma.user.findMany).not.toHaveBeenCalled();
      expect(prisma.user.count).not.toHaveBeenCalled();
    });

    it('should reject createdFrom greater than createdTo with BadRequestException', async () => {
      await expect(
        services.userReadService.findAll(
          {
            createdFrom: '2026-11-10',
            createdTo: '2026-11-01',
          },
          'sa-id',
          'SUPER_ADMIN',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should correctly apply search, status, and role filters', async () => {
      prisma.user.count.mockResolvedValue(1);
      prisma.user.findMany.mockResolvedValue([]);

      await services.userReadService.findAll(
        {
          search: 'rahul',
          status: RecordStatus.ACTIVE,
          role: 'DEVELOPER',
        },
        'sa-id',
        'SUPER_ADMIN',
      );

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: expect.arrayContaining([
              expect.objectContaining({
                OR: [
                  { name: { contains: 'rahul' } },
                  { email: { contains: 'rahul' } },
                  { userCode: { contains: 'rahul' } },
                ],
              }),
              { status: RecordStatus.ACTIVE },
              expect.objectContaining({
                userRoles: {
                  some: {
                    OR: [{ roleId: 'DEVELOPER' }, { role: { code: 'DEVELOPER' } }],
                  },
                },
              }),
            ]),
          },
        }),
      );
    });
  });
});
