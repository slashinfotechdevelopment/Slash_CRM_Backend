import { ForbiddenException } from '@nestjs/common';
import { DataScope, RecordStatus } from '../../generated/prisma/enums';
import { createRoleFixture } from './utils/role-fixture.util';

describe('RolesService', () => {
  let fixture: Awaited<ReturnType<typeof createRoleFixture>>;

  beforeEach(async () => {
    fixture = await createRoleFixture();
  });

  describe('replacePermissions', () => {
    it('should forbid replacing permissions on SUPER_ADMIN role', async () => {
      fixture.prisma.role.findUnique.mockResolvedValue({
        id: 'r-sa',
        code: 'SUPER_ADMIN',
        permissions: [],
        _count: { users: 1 },
      });

      await expect(
        fixture.roleGrantService.replacePermissions('r-sa', {
          permissions: [{ permissionId: 'p1', dataScope: DataScope.ALL }],
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should enforce delegation authority for non-Super Admin', async () => {
      fixture.prisma.role.findUnique.mockResolvedValue({
        id: 'r-custom',
        code: 'CUSTOM',
        permissions: [],
        _count: { users: 0 },
      });

      fixture.prisma.permission.count.mockResolvedValue(1);
      fixture.prisma.permission.findMany.mockResolvedValue([{ id: 'p-secret', code: 'audit_logs.view' }]);

      // User has only leads.view
      fixture.prisma.userRole.findMany.mockResolvedValue([
        {
          role: {
            status: RecordStatus.ACTIVE,
            deletedAt: null,
            permissions: [{ permission: { code: 'leads.view', status: RecordStatus.ACTIVE } }],
          },
        },
      ]);
      fixture.prisma.userPermission.findMany.mockResolvedValue([]);

      await expect(
        fixture.roleGrantService.replacePermissions(
          'r-custom',
          { permissions: [{ permissionId: 'p-secret', dataScope: DataScope.ALL }] },
          'admin-user',
          'ADMIN',
        ),
      ).rejects.toThrow('Cannot delegate permissions you do not possess: [audit_logs.view]');
    });

    it('should allow Super Admin to replace permissions universally', async () => {
      fixture.prisma.role.findUnique
        .mockResolvedValueOnce({
          id: 'r-custom',
          code: 'CUSTOM',
          permissions: [],
          _count: { users: 0 },
        })
        .mockResolvedValueOnce({
          id: 'r-custom',
          code: 'CUSTOM',
          permissions: [{ permissionId: 'p-1', dataScope: DataScope.ALL }],
          _count: { users: 0 },
        });

      fixture.prisma.permission.count.mockResolvedValue(1);
      fixture.prisma.rolePermission.deleteMany.mockResolvedValue({ count: 1 });
      fixture.prisma.rolePermission.create.mockResolvedValue({});

      const res = await fixture.roleGrantService.replacePermissions(
        'r-custom',
        { permissions: [{ permissionId: 'p-1', dataScope: DataScope.ALL }] },
        'sa-user',
        'SUPER_ADMIN',
      );

      expect(res.id).toBe('r-custom');
      expect(fixture.prisma.rolePermission.deleteMany).toHaveBeenCalled();
      expect(fixture.prisma.rolePermission.create).toHaveBeenCalled();
    });
  });
});
