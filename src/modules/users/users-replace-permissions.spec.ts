import { ForbiddenException } from '@nestjs/common';
import { DataScope, RecordStatus } from '../../generated/prisma/enums';
import { createUsersServiceFixture, allowScope } from './utils/user-test-fixture.util';

describe('UsersService - Stage 1 & Stage 2', () => {
  let services: Awaited<ReturnType<typeof createUsersServiceFixture>>['services'];
  let prisma: any;
  let auditService: any;
  let rolesService: any;

  beforeEach(async () => {
    ({ services, prisma, auditService, rolesService } = await createUsersServiceFixture());
  });

  describe('Stage 4 - Individual Permission Overrides', () => {
    describe('replacePermissions', () => {
      it('should replace permission overrides with ALLOW and DENY effects', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userType: { code: 'EMPLOYEE' },
        });
        prisma.permission.findMany.mockResolvedValue([
          {
            id: 'p-leads-view',
            code: 'leads.view',
            status: RecordStatus.ACTIVE,
          },
          {
            id: 'p-inv-appr',
            code: 'invoices.approve',
            status: RecordStatus.ACTIVE,
          },
        ]);

        const result = await services.userPermissionAssignmentService.replacePermissions(
          'u-target',
          {
            permissions: [
              {
                code: 'leads.view',
                effect: 'ALLOW' as any,
                dataScope: DataScope.ASSIGNED,
                reason: 'Sales team assignment',
              },
              {
                code: 'invoices.approve',
                effect: 'DENY' as any,
                reason: 'Finance restriction',
              },
            ],
          },
          'sa-id',
          'SUPER_ADMIN',
        );

        expect(result.permissions).toHaveLength(2);
        expect(result.permissions[0].effect).toBe('ALLOW');
        expect(result.permissions[0].dataScope).toBe(DataScope.ASSIGNED);
        expect(result.permissions[1].effect).toBe('DENY');
        expect(result.permissions[1].dataScope).toBeNull();
        expect(auditService.logAudit).toHaveBeenCalled();
      });

      it('should throw ForbiddenException if Admin tries to modify Super Admin permissions', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-sa',
          userType: { code: 'SUPER_ADMIN' },
        });

        await expect(
          services.userPermissionAssignmentService.replacePermissions(
            'u-sa',
            { permissions: [] },
            'admin-id',
            'EMPLOYEE',
          ),
        ).rejects.toThrow(ForbiddenException);
      });

      it('should throw ForbiddenException if non-super-admin tries to modify their own permissions', async () => {
        allowScope(prisma, 'permissions.assign');
        prisma.user.findFirst.mockResolvedValue({
          id: 'admin-id',
          userType: { code: 'EMPLOYEE' },
        });

        await expect(
          services.userPermissionAssignmentService.replacePermissions(
            'admin-id',
            { permissions: [] },
            'admin-id',
            'EMPLOYEE',
          ),
        ).rejects.toThrow(ForbiddenException);
      });

      it('should throw ForbiddenException if Admin grants ALLOW for a permission they do not possess', async () => {
        allowScope(prisma, 'permissions.assign');
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userType: { code: 'EMPLOYEE' },
        });
        prisma.permission.findMany.mockResolvedValue([
          {
            id: 'p-settings',
            code: 'settings.update',
            status: RecordStatus.ACTIVE,
          },
        ]);
        rolesService.getActorEffectivePermissions.mockResolvedValue(
          new Set(['users.view']),
        );

        await expect(
          services.userPermissionAssignmentService.replacePermissions(
            'u-target',
            {
              permissions: [
                {
                  code: 'settings.update',
                  effect: 'ALLOW' as any,
                },
              ],
            },
            'admin-id',
            'EMPLOYEE',
          ),
        ).rejects.toThrow(ForbiddenException);
      });

      it('should allow Admin to grant DENY override even for permissions they lack', async () => {
        allowScope(prisma, 'permissions.assign');
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userType: { code: 'EMPLOYEE' },
        });
        prisma.permission.findMany.mockResolvedValue([
          {
            id: 'p-settings',
            code: 'settings.update',
            status: RecordStatus.ACTIVE,
          },
        ]);
        rolesService.getActorEffectivePermissions.mockResolvedValue(
          new Set(['users.view']),
        );

        const result = await services.userPermissionAssignmentService.replacePermissions(
          'u-target',
          {
            permissions: [
              {
                code: 'settings.update',
                effect: 'DENY' as any,
                reason: 'Block settings',
              },
            ],
          },
          'admin-id',
          'EMPLOYEE',
        );

        expect(result.permissions[0].effect).toBe('DENY');
      });
    });
  });
});
