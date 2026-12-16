import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { RecordStatus } from '../../generated/prisma/enums';
import { createUsersServiceFixture, allowScope } from './utils/user-test-fixture.util';

describe('UsersService - Stage 1 & Stage 2', () => {
  let services: Awaited<ReturnType<typeof createUsersServiceFixture>>['services'];
  let prisma: any;
  let auditService: any;
  let rolesService: any;

  beforeEach(async () => {
    ({ services, prisma, auditService, rolesService } = await createUsersServiceFixture());
  });

  describe('Stage 4 - Role Assignment Management', () => {
    describe('addRoles', () => {
      it('should add roles to user without removing existing assignments and be idempotent', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userType: { code: 'EMPLOYEE' },
        });
        prisma.role.findMany.mockResolvedValue([
          {
            id: 'r-dev',
            code: 'DEVELOPER',
            name: 'Developer',
            permissions: [],
          },
          {
            id: 'r-sales',
            code: 'SALES',
            name: 'Sales',
            permissions: [],
          },
        ]);
        // User already has DEVELOPER
        prisma.userRole.findMany
          .mockResolvedValueOnce([{ roleId: 'r-dev' }]) // existingAssignments
          .mockResolvedValueOnce([
            { role: { id: 'r-dev', code: 'DEVELOPER', name: 'Developer' } },
            { role: { id: 'r-sales', code: 'SALES', name: 'Sales' } },
          ]); // updatedUserRoles

        const result = await services.userRoleAssignmentService.addRoles(
          'u-target',
          { roles: ['DEVELOPER', 'SALES'] },
          'sa-id',
          'SUPER_ADMIN',
        );

        expect(result.roles).toHaveLength(2);
        expect(auditService.logAudit).toHaveBeenCalled();
      });

      it('should throw NotFoundException if target user not found', async () => {
        prisma.user.findFirst.mockResolvedValue(null);

        await expect(
          services.userRoleAssignmentService.addRoles(
            'u-nonexistent',
            { roles: ['DEVELOPER'] },
            'sa-id',
            'SUPER_ADMIN',
          ),
        ).rejects.toThrow(NotFoundException);
      });

      it('should throw ForbiddenException if Admin tries to add roles to Super Admin', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-sa',
          userType: { code: 'SUPER_ADMIN' },
        });

        await expect(
          services.userRoleAssignmentService.addRoles(
            'u-sa',
            { roles: ['DEVELOPER'] },
            'admin-id',
            'EMPLOYEE',
          ),
        ).rejects.toThrow(ForbiddenException);
      });

      it('should throw ForbiddenException if Admin lacks delegation authority', async () => {
        allowScope(prisma, 'roles.assign');
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userType: { code: 'EMPLOYEE' },
        });
        prisma.role.findMany.mockResolvedValue([
          {
            id: 'r-dev',
            code: 'DEVELOPER',
            name: 'Developer',
            permissions: [
              {
                permission: {
                  code: 'settings.update',
                  status: RecordStatus.ACTIVE,
                },
              },
            ],
          },
        ]);
        rolesService.getActorEffectivePermissions.mockResolvedValue(
          new Set(['users.view']),
        );

        await expect(
          services.userRoleAssignmentService.addRoles(
            'u-target',
            { roles: ['DEVELOPER'] },
            'admin-id',
            'EMPLOYEE',
          ),
        ).rejects.toThrow(ForbiddenException);
      });
    });

    describe('removeRole', () => {
      it('should remove a specific role assignment from a user successfully', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userType: { code: 'EMPLOYEE' },
        });
        prisma.role.findFirst.mockResolvedValue({
          id: 'r-dev',
          code: 'DEVELOPER',
          name: 'Developer',
        });
        prisma.userRole.findUnique.mockResolvedValue({
          userId: 'u-target',
          roleId: 'r-dev',
        });
        prisma.userRole.delete.mockResolvedValue({});

        const result = await services.userRoleAssignmentService.removeRole(
          'u-target',
          'DEVELOPER',
          'sa-id',
          'SUPER_ADMIN',
        );

        expect(result.message).toContain('Developer');
        expect(auditService.logAudit).toHaveBeenCalled();
      });

      it('should throw NotFoundException if user not found', async () => {
        prisma.user.findFirst.mockResolvedValue(null);

        await expect(
          services.userRoleAssignmentService.removeRole(
            'u-nonexistent',
            'DEVELOPER',
            'sa-id',
            'SUPER_ADMIN',
          ),
        ).rejects.toThrow(NotFoundException);
      });

      it('should throw ForbiddenException if Admin tries to remove role from Super Admin', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-sa',
          userType: { code: 'SUPER_ADMIN' },
        });

        await expect(
          services.userRoleAssignmentService.removeRole(
            'u-sa',
            'DEVELOPER',
            'admin-id',
            'EMPLOYEE',
          ),
        ).rejects.toThrow(ForbiddenException);
      });

      it('should throw ForbiddenException on self-role removal by non-super-admin', async () => {
        allowScope(prisma, 'roles.assign');
        prisma.user.findFirst.mockResolvedValue({
          id: 'admin-id',
          userType: { code: 'EMPLOYEE' },
        });

        await expect(
          services.userRoleAssignmentService.removeRole(
            'admin-id',
            'DEVELOPER',
            'admin-id',
            'EMPLOYEE',
          ),
        ).rejects.toThrow(ForbiddenException);
      });

      it('should throw NotFoundException if role does not exist', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userType: { code: 'EMPLOYEE' },
        });
        prisma.role.findFirst.mockResolvedValue(null);

        await expect(
          services.userRoleAssignmentService.removeRole(
            'u-target',
            'NONEXISTENT',
            'sa-id',
            'SUPER_ADMIN',
          ),
        ).rejects.toThrow(NotFoundException);
      });

      it('should throw NotFoundException if role is not assigned to the user', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userType: { code: 'EMPLOYEE' },
        });
        prisma.role.findFirst.mockResolvedValue({
          id: 'r-dev',
          code: 'DEVELOPER',
          name: 'Developer',
        });
        prisma.userRole.findUnique.mockResolvedValue(null);

        await expect(
          services.userRoleAssignmentService.removeRole(
            'u-target',
            'DEVELOPER',
            'sa-id',
            'SUPER_ADMIN',
          ),
        ).rejects.toThrow(NotFoundException);
      });
    });
  });
});
