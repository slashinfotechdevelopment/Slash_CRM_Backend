import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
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
    describe('replaceRoles', () => {
      it('should allow Super Admin to replace user roles successfully', async () => {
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
        ]);
        prisma.userRole.findMany.mockResolvedValue([]);

        const result = await services.userRoleAssignmentService.replaceRoles(
          'u-target',
          { roles: ['DEVELOPER'] },
          'sa-id',
          'SUPER_ADMIN',
        );

        expect(result.userId).toBe('u-target');
        expect(result.roles).toHaveLength(1);
        expect(result.roles[0].code).toBe('DEVELOPER');
        expect(auditService.logAudit).toHaveBeenCalled();
      });

      it('should throw NotFoundException if target user not found', async () => {
        prisma.user.findFirst.mockResolvedValue(null);

        await expect(
          services.userRoleAssignmentService.replaceRoles(
            'u-nonexistent',
            { roles: ['DEVELOPER'] },
            'sa-id',
            'SUPER_ADMIN',
          ),
        ).rejects.toThrow(NotFoundException);
      });

      it('should throw ForbiddenException if Admin tries to modify Super Admin roles', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-sa',
          userType: { code: 'SUPER_ADMIN' },
        });

        await expect(
          services.userRoleAssignmentService.replaceRoles(
            'u-sa',
            { roles: ['DEVELOPER'] },
            'admin-id',
            'EMPLOYEE',
          ),
        ).rejects.toThrow(ForbiddenException);
      });

      it('should throw ForbiddenException if non-admin tries to modify roles', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userType: { code: 'EMPLOYEE' },
        });

        await expect(
          services.userRoleAssignmentService.replaceRoles(
            'u-target',
            { roles: ['DEVELOPER'] },
            'emp-id',
            'EMPLOYEE',
          ),
        ).rejects.toThrow(ForbiddenException);
      });

      it('should throw ForbiddenException on self-role modification by non-super-admin', async () => {
        allowScope(prisma, 'roles.assign');
        prisma.user.findFirst.mockResolvedValue({
          id: 'admin-id',
          userType: { code: 'EMPLOYEE' },
        });

        await expect(
          services.userRoleAssignmentService.replaceRoles(
            'admin-id',
            { roles: ['DEVELOPER'] },
            'admin-id',
            'EMPLOYEE',
          ),
        ).rejects.toThrow(ForbiddenException);
      });

      it('should throw BadRequestException if any specified role is invalid or not found', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userType: { code: 'EMPLOYEE' },
        });
        prisma.role.findMany.mockResolvedValue([]); // Role not found

        await expect(
          services.userRoleAssignmentService.replaceRoles(
            'u-target',
            { roles: ['NONEXISTENT_ROLE'] },
            'sa-id',
            'SUPER_ADMIN',
          ),
        ).rejects.toThrow(BadRequestException);
      });

      it('should throw ForbiddenException if attempting to assign SUPER_ADMIN role', async () => {
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userType: { code: 'EMPLOYEE' },
        });
        prisma.role.findMany.mockResolvedValue([
          {
            id: 'r-sa',
            code: 'SUPER_ADMIN',
            name: 'Super Admin',
            permissions: [],
          },
        ]);

        await expect(
          services.userRoleAssignmentService.replaceRoles(
            'u-target',
            { roles: ['SUPER_ADMIN'] },
            'sa-id',
            'SUPER_ADMIN',
          ),
        ).rejects.toThrow(ForbiddenException);
      });

      it('should throw ForbiddenException if Admin assigns a role containing permissions outside their authority', async () => {
        allowScope(prisma, 'roles.assign');
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userType: { code: 'EMPLOYEE' },
        });
        prisma.role.findMany.mockResolvedValue([
          {
            id: 'r-pm',
            code: 'PROJECT_MANAGER',
            name: 'Project Manager',
            permissions: [
              {
                permission: {
                  code: 'audit_logs.view',
                  status: RecordStatus.ACTIVE,
                },
              },
            ],
          },
        ]);
        rolesService.getActorEffectivePermissions.mockResolvedValue(
          new Set(['users.view', 'leads.view']),
        );

        await expect(
          services.userRoleAssignmentService.replaceRoles(
            'u-target',
            { roles: ['PROJECT_MANAGER'] },
            'admin-id',
            'EMPLOYEE',
          ),
        ).rejects.toThrow(ForbiddenException);
      });

      it('should allow Admin to assign role if they possess all role permissions', async () => {
        allowScope(prisma, 'roles.assign');
        prisma.user.findFirst.mockResolvedValue({
          id: 'u-target',
          userType: { code: 'EMPLOYEE' },
        });
        prisma.role.findMany.mockResolvedValue([
          {
            id: 'r-sales',
            code: 'SALES',
            name: 'Sales',
            permissions: [
              {
                permission: {
                  code: 'leads.view',
                  status: RecordStatus.ACTIVE,
                },
              },
            ],
          },
        ]);
        rolesService.getActorEffectivePermissions.mockResolvedValue(
          new Set(['leads.view', 'leads.create']),
        );
        prisma.userRole.findMany.mockResolvedValue([]);

        const result = await services.userRoleAssignmentService.replaceRoles(
          'u-target',
          { roles: ['SALES'] },
          'admin-id',
          'EMPLOYEE',
        );

        expect(result.userId).toBe('u-target');
        expect(result.roles[0].code).toBe('SALES');
      });
    });
  });
});
