import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { DataScope, RecordStatus } from '../../generated/prisma/enums';
import { createRoleFixture } from './utils/role-fixture.util';

describe('RolesService', () => {
  let fixture: Awaited<ReturnType<typeof createRoleFixture>>;

  beforeEach(async () => {
    fixture = await createRoleFixture();
  });

  describe('create', () => {
    it('should create a custom role successfully', async () => {
      fixture.prisma.role.findUnique
        .mockResolvedValueOnce(null) // existence check
        .mockResolvedValueOnce({ // findOne after creation
          id: 'r1',
          code: 'BRANCH_MANAGER',
          name: 'Branch Manager',
          permissions: [],
          _count: { users: 0 },
        });

      fixture.prisma.role.create.mockResolvedValue({ id: 'r1', code: 'BRANCH_MANAGER' });

      const result = await fixture.roleLifecycleService.create({
        code: 'BRANCH_MANAGER',
        name: 'Branch Manager',
      });

      expect(result.code).toBe('BRANCH_MANAGER');
      expect(fixture.prisma.role.create).toHaveBeenCalled();
      expect(fixture.auditService.logAudit).toHaveBeenCalled();
    });

    it('should reject duplicate role code', async () => {
      fixture.prisma.role.findUnique.mockResolvedValue({ id: 'existing' });

      await expect(
        fixture.roleLifecycleService.create({ code: 'ADMIN', name: 'Admin' }),
      ).rejects.toThrow(ConflictException);
    });

    it('should reject role creation with unauthorized permission delegation by non-Super Admin', async () => {
      fixture.prisma.role.findUnique.mockResolvedValue(null);
      fixture.prisma.permission.count.mockResolvedValue(1);
      fixture.prisma.permission.findMany.mockResolvedValue([{ id: 'p1', code: 'users.delete' }]);

      // Actor has only leads.view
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
        fixture.roleLifecycleService.create(
          {
            code: 'CUSTOM_ROLE',
            name: 'Custom Role',
            permissions: [{ permissionId: 'p1', dataScope: DataScope.ALL }],
          },
          'admin-user-id',
          'ADMIN',
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('update', () => {
    it('should protect Super Admin role from deactivation', async () => {
      fixture.prisma.role.findUnique.mockResolvedValue({
        id: 'r-sa',
        code: 'SUPER_ADMIN',
        name: 'Super Admin',
        isSystem: true,
        permissions: [],
        _count: { users: 1 },
      });

      await expect(
        fixture.roleLifecycleService.update('r-sa', { status: RecordStatus.INACTIVE }, 'sa-id', 'SUPER_ADMIN'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject system role modification by non-Super Admin', async () => {
      fixture.prisma.role.findUnique.mockResolvedValue({
        id: 'r-admin',
        code: 'ADMIN',
        name: 'Admin',
        isSystem: true,
        permissions: [],
        _count: { users: 2 },
      });

      await expect(
        fixture.roleLifecycleService.update('r-admin', { name: 'Renamed Admin' }, 'admin-id', 'ADMIN'),
      ).rejects.toThrow('Only Super Admin can modify protected system roles.');
    });

    it('should allow Super Admin to modify system role metadata', async () => {
      fixture.prisma.role.findUnique.mockResolvedValue({
        id: 'r-admin',
        code: 'ADMIN',
        name: 'Admin',
        isSystem: true,
        permissions: [],
        _count: { users: 2 },
      });

      fixture.prisma.role.update.mockResolvedValue({
        id: 'r-admin',
        name: 'Updated Admin Name',
      });

      const res = await fixture.roleLifecycleService.update(
        'r-admin',
        { name: 'Updated Admin Name' },
        'sa-id',
        'SUPER_ADMIN',
      );

      expect(res.name).toBe('Updated Admin Name');
      expect(fixture.prisma.role.update).toHaveBeenCalled();
    });

    it('should reject update on soft-deleted role with 404', async () => {
      fixture.prisma.role.findUnique.mockResolvedValue({
        id: 'r-deleted',
        code: 'OLD_ROLE',
        name: 'Old Role',
        deletedAt: new Date(),
      });

      await expect(
        fixture.roleLifecycleService.update('r-deleted', { name: 'New Name' }, 'sa-id', 'SUPER_ADMIN'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('findOne', () => {
    it('should throw NotFoundException for soft-deleted role by default', async () => {
      fixture.prisma.role.findUnique.mockResolvedValue({
        id: 'r-del',
        deletedAt: new Date(),
      });

      await expect(fixture.roleQueryRepository.findOne('r-del')).rejects.toThrow(NotFoundException);
    });

    it('should return soft-deleted role when includeDeleted is true', async () => {
      fixture.prisma.role.findUnique.mockResolvedValue({
        id: 'r-del',
        name: 'Deleted Role',
        deletedAt: new Date(),
      });

      const role = await fixture.roleQueryRepository.findOne('r-del', true);
      expect(role.id).toBe('r-del');
    });
  });

  describe('remove', () => {
    it('should prevent deletion of protected system roles', async () => {
      fixture.prisma.role.findUnique.mockResolvedValue({
        id: 'r-sys',
        code: 'ADMIN',
        name: 'Admin',
        isSystem: true,
      });

      await expect(fixture.roleLifecycleService.remove('r-sys')).rejects.toThrow(BadRequestException);
    });

    it('should prevent deletion of roles assigned to active users', async () => {
      fixture.prisma.role.findUnique.mockResolvedValue({
        id: 'r-custom',
        code: 'CUSTOM_ROLE',
        name: 'Custom Role',
        isSystem: false,
      });

      fixture.prisma.userRole.count.mockResolvedValue(3); // 3 active users assigned

      await expect(fixture.roleLifecycleService.remove('r-custom')).rejects.toThrow(
        'is currently assigned to 3 active user(s)',
      );
    });

    it('should soft delete role when safety checks pass', async () => {
      fixture.prisma.role.findUnique.mockResolvedValue({
        id: 'r-custom',
        code: 'CUSTOM_ROLE',
        name: 'Custom Role',
        isSystem: false,
      });

      fixture.prisma.userRole.count.mockResolvedValue(0); // 0 active users
      fixture.prisma.role.update.mockResolvedValue({});

      const result = await fixture.roleLifecycleService.remove('r-custom');

      expect(result.message).toContain('soft deleted successfully');
      expect(fixture.prisma.role.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'r-custom' },
          data: expect.objectContaining({ status: RecordStatus.INACTIVE }),
        }),
      );
    });
  });

  describe('restore', () => {
    it('should forbid non-Super Admin from restoring roles', async () => {
      await expect(
        fixture.roleLifecycleService.restore('r-1', 'admin-id', 'ADMIN'),
      ).rejects.toThrow('Only Super Admin can restore roles.');
    });

    it('should reject restoration if role is not deleted', async () => {
      fixture.prisma.role.findUnique.mockResolvedValue({
        id: 'r-1',
        name: 'Active Role',
        deletedAt: null,
      });

      await expect(
        fixture.roleLifecycleService.restore('r-1', 'sa-id', 'SUPER_ADMIN'),
      ).rejects.toThrow('is not deleted');
    });

    it('should reject restoration of system role', async () => {
      fixture.prisma.role.findUnique.mockResolvedValue({
        id: 'r-sys',
        name: 'System Role',
        isSystem: true,
        deletedAt: new Date(),
      });

      await expect(
        fixture.roleLifecycleService.restore('r-sys', 'sa-id', 'SUPER_ADMIN'),
      ).rejects.toThrow('Protected system roles cannot be restored');
    });

    it('should successfully restore a soft-deleted custom role', async () => {
      fixture.prisma.role.findUnique.mockResolvedValue({
        id: 'r-custom',
        name: 'Custom Role',
        isSystem: false,
        deletedAt: new Date(),
      });

      fixture.prisma.role.update.mockResolvedValue({
        id: 'r-custom',
        name: 'Custom Role',
        deletedAt: null,
        status: RecordStatus.ACTIVE,
      });

      const res = await fixture.roleLifecycleService.restore('r-custom', 'sa-id', 'SUPER_ADMIN');

      expect(res.deletedAt).toBeNull();
      expect(res.status).toBe(RecordStatus.ACTIVE);
      expect(fixture.auditService.logAudit).toHaveBeenCalled();
    });
  });
});
