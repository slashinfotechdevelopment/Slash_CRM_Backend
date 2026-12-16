import { ConflictException, ForbiddenException } from '@nestjs/common';
import { RecordStatus } from '../../generated/prisma/enums';
import { createUsersServiceFixture, allowScope } from './utils/user-test-fixture.util';

describe('UsersService - Stage 1 & Stage 2', () => {
  let services: Awaited<ReturnType<typeof createUsersServiceFixture>>['services'];
  let prisma: any;
  let rolesService: any;

  beforeEach(async () => {
    ({ services, prisma, rolesService } = await createUsersServiceFixture());
  });

  describe('create - Roles & Delegation Enforcement', () => {
    it('should forbid Admin from assigning SUPER_ADMIN role', async () => {
      allowScope(prisma, 'users.create');
      prisma.userType.findFirst.mockResolvedValue({
        id: 'ut-emp',
        code: 'EMPLOYEE',
        status: RecordStatus.ACTIVE,
      });
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        services.userCreateService.create(
          {
            userType: 'EMPLOYEE',
            name: 'Sneaky User',
            email: 'sneaky@example.com',
            roles: ['SUPER_ADMIN'],
            profile: { designation: 'Dev' },
          },
          'admin-id',
          'EMPLOYEE',
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should forbid Admin from assigning roles containing permissions they do not possess', async () => {
      allowScope(prisma, 'users.create');
      prisma.userType.findFirst.mockResolvedValue({
        id: 'ut-emp',
        code: 'EMPLOYEE',
        status: RecordStatus.ACTIVE,
      });
      prisma.user.findUnique.mockResolvedValue(null);

      prisma.role.findMany.mockResolvedValue([
        {
          id: 'r-sys',
          code: 'SYSTEM_SETTINGS',
          status: RecordStatus.ACTIVE,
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
        new Set(['leads.view', 'leads.create']),
      );

      await expect(
        services.userCreateService.create(
          {
            userType: 'EMPLOYEE',
            name: 'Employee Target',
            email: 'target@example.com',
            roles: ['SYSTEM_SETTINGS'],
            profile: { designation: 'Dev' },
          },
          'admin-id',
          'EMPLOYEE',
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('create - Duplicate Email & Phone', () => {
    it('should reject duplicate email with ConflictException', async () => {
      prisma.userType.findFirst.mockResolvedValue({
        id: 'ut-emp',
        code: 'EMPLOYEE',
        status: RecordStatus.ACTIVE,
      });
      prisma.user.findUnique.mockResolvedValue({ id: 'u-dup' });

      await expect(
        services.userCreateService.create(
          {
            userType: 'EMPLOYEE',
            name: 'Duplicate User',
            email: 'duplicate@example.com',
            profile: { designation: 'Dev' },
          },
          'sa-id',
          'SUPER_ADMIN',
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('should reject duplicate phone with ConflictException', async () => {
      prisma.userType.findFirst.mockResolvedValue({
        id: 'ut-emp',
        code: 'EMPLOYEE',
        status: RecordStatus.ACTIVE,
      });
      prisma.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'u-phone-dup' });

      await expect(
        services.userCreateService.create(
          {
            userType: 'EMPLOYEE',
            name: 'Phone Duplicate',
            email: 'newphone@example.com',
            phone: '+919876543210',
            profile: { designation: 'Dev' },
          },
          'sa-id',
          'SUPER_ADMIN',
        ),
      ).rejects.toThrow(ConflictException);
    });
  });
});
