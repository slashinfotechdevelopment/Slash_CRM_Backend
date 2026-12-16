import { NotFoundException } from '@nestjs/common';
import { DataScope, RecordStatus } from '../../generated/prisma/enums';
import { createUsersServiceFixture, allowScope } from './utils/user-test-fixture.util';

describe('UsersService - Stage 1 & Stage 2', () => {
  let services: Awaited<ReturnType<typeof createUsersServiceFixture>>['services'];
  let prisma: any;

  beforeEach(async () => {
    ({ services, prisma } = await createUsersServiceFixture());
  });

  describe('Stage 4 - Individual Permission Overrides', () => {
    describe('getEffectivePermissions', () => {
      it('should return 0 permissions and empty roles for inactive or soft-deleted user', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-inactive',
          userCode: 'EMP999',
          status: RecordStatus.INACTIVE,
          deletedAt: null,
          userType: { code: 'EMPLOYEE' },
          userRoles: [],
          userPermissions: [],
        });

        const result = await services.userPermissionQueryService.getEffectivePermissions(
          'u-inactive',
          'sa-id',
          'SUPER_ADMIN',
        );

        expect(result.permissions).toHaveLength(0);
        expect(result.roles).toHaveLength(0);
      });

      it('should return ALL active permissions for Super Admin account with DataScope.ALL', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-sa',
          userCode: 'SA001',
          status: RecordStatus.ACTIVE,
          deletedAt: null,
          userType: { code: 'SUPER_ADMIN' },
          userRoles: [],
          userPermissions: [],
        });
        prisma.permission.findMany.mockResolvedValue([
          {
            code: 'users.create',
            name: 'Create User',
            module: 'users',
            action: 'create',
          },
          {
            code: 'leads.view',
            name: 'View Leads',
            module: 'leads',
            action: 'view',
          },
        ]);

        const result = await services.userPermissionQueryService.getEffectivePermissions(
          'u-sa',
          'sa-id',
          'SUPER_ADMIN',
        );

        expect(result.roles).toContain('SUPER_ADMIN');
        expect(result.permissions).toHaveLength(2);
        expect(result.permissions[0].dataScope).toBe(DataScope.ALL);
        expect(result.permissions[0].source).toBe('SYSTEM');
      });

      it('should hide Super Admin accounts from ordinary Admin (404 Not Found)', async () => {
        allowScope(prisma, 'users.view');
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-sa',
          userCode: 'SA001',
          status: RecordStatus.ACTIVE,
          deletedAt: null,
          userType: { code: 'SUPER_ADMIN' },
        });

        await expect(
          services.userPermissionQueryService.getEffectivePermissions(
            'u-sa',
            'admin-id',
            'EMPLOYEE',
          ),
        ).rejects.toThrow(NotFoundException);
      });

      it('should enforce 5-tier precedence: direct DENY overrides role ALLOW', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userCode: 'EMP001',
          status: RecordStatus.ACTIVE,
          deletedAt: null,
          userType: { code: 'EMPLOYEE' },
          userPermissions: [
            {
              effect: 'DENY',
              reason: 'Restricted for audit',
              permission: {
                code: 'leads.view',
                name: 'View Leads',
                module: 'leads',
                action: 'view',
                status: RecordStatus.ACTIVE,
              },
            },
          ],
          userRoles: [
            {
              role: {
                code: 'SALES',
                status: RecordStatus.ACTIVE,
                deletedAt: null,
                permissions: [
                  {
                    dataScope: DataScope.ALL,
                    permission: {
                      code: 'leads.view',
                      name: 'View Leads',
                      module: 'leads',
                      action: 'view',
                      status: RecordStatus.ACTIVE,
                    },
                  },
                ],
              },
            },
          ],
        });

        const result = await services.userPermissionQueryService.getEffectivePermissions(
          'u-target',
          'sa-id',
          'SUPER_ADMIN',
        );

        const leadsPerm = result.permissions.find(
          (p) => p.code === 'leads.view',
        );
        expect(leadsPerm).toBeDefined();
        expect(leadsPerm?.effect).toBe('DENY');
        expect(leadsPerm?.source).toBe('USER_OVERRIDE');
        expect((leadsPerm as any)?.reason).toBe('Restricted for audit');
      });

      it('should merge role permissions selecting the highest data scope (ALL > DEPARTMENT > ASSIGNED > OWN)', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userCode: 'EMP001',
          status: RecordStatus.ACTIVE,
          deletedAt: null,
          userType: { code: 'EMPLOYEE' },
          userPermissions: [],
          userRoles: [
            {
              role: {
                code: 'JUNIOR_SALES',
                status: RecordStatus.ACTIVE,
                deletedAt: null,
                permissions: [
                  {
                    dataScope: DataScope.OWN,
                    permission: {
                      code: 'leads.view',
                      name: 'View Leads',
                      module: 'leads',
                      action: 'view',
                      status: RecordStatus.ACTIVE,
                    },
                  },
                ],
              },
            },
            {
              role: {
                code: 'REGIONAL_SALES',
                status: RecordStatus.ACTIVE,
                deletedAt: null,
                permissions: [
                  {
                    dataScope: DataScope.DEPARTMENT,
                    permission: {
                      code: 'leads.view',
                      name: 'View Leads',
                      module: 'leads',
                      action: 'view',
                      status: RecordStatus.ACTIVE,
                    },
                  },
                ],
              },
            },
          ],
        });

        const result = await services.userPermissionQueryService.getEffectivePermissions(
          'u-target',
          'sa-id',
          'SUPER_ADMIN',
        );

        const leadsPerm = result.permissions.find(
          (p) => p.code === 'leads.view',
        );
        expect(leadsPerm).toBeDefined();
        expect(leadsPerm?.effect).toBe('ALLOW');
        expect(leadsPerm?.dataScope).toBe(DataScope.DEPARTMENT);
        expect(leadsPerm?.source).toBe('ROLE');
      });
    });
  });
});
