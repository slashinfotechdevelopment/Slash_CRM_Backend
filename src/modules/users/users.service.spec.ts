import type { CreateUserDto } from './dto/create-user.dto';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { RecordStatus } from '../../generated/prisma/enums';
import { createUsersServiceFixture, allowScope } from './utils/user-test-fixture.util';

describe('UsersService - Stage 1 & Stage 2', () => {
  let services: Awaited<ReturnType<typeof createUsersServiceFixture>>['services'];
  let prisma: any;
  let userCodeService: any;

  beforeEach(async () => {
    ({ services, prisma, userCodeService } = await createUsersServiceFixture());
  });

  // ==========================================
  // STAGE 1: CREATION TESTS
  // ==========================================
  describe('create - Authorization & User Types', () => {
    it('should reject creation of SUPER_ADMIN through ordinary user CRUD', async () => {
      await expect(
        services.userCreateService.create(
          {
            userType: 'SUPER_ADMIN',
            name: 'New Super Admin',
            email: 'sa2@example.com',
          } as unknown as CreateUserDto,
          'sa-id',
          'SUPER_ADMIN',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should forbid non-administrators from creating users', async () => {
      await expect(
        services.userCreateService.create(
          {
            userType: 'EMPLOYEE',
            name: 'Employee One',
            email: 'emp1@example.com',
            profile: { designation: 'Developer' },
          },
          'emp-id',
          'EMPLOYEE',
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject ADMIN account creation by staff', async () => {
      await expect(services.userCreateService.create({
        userType: 'ADMIN', name: 'Legacy Account', email: 'legacy@example.com',
      } as unknown as CreateUserDto, 'actor-id', 'EMPLOYEE')).rejects.toThrow(BadRequestException);
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(userCodeService.generateNextCode).not.toHaveBeenCalled();
    });

    it('should forbid ADMIN from creating accounts other than EMPLOYEE', async () => {
      await expect(
        services.userCreateService.create(
          {
            userType: 'SUPER_ADMIN',
            name: 'Admin escalation',
            email: 'super@example.com',
          } as unknown as CreateUserDto,
          'admin-id',
          'EMPLOYEE',
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('create - Super Admin Creates Admin', () => {
    it('should reject ADMIN account creation by Super Admin', async () => {
      await expect(services.userCreateService.create({
        userType: 'ADMIN', name: 'Legacy Account', email: 'legacy@example.com',
      } as unknown as CreateUserDto, 'actor-id', 'SUPER_ADMIN')).rejects.toThrow(BadRequestException);
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(userCodeService.generateNextCode).not.toHaveBeenCalled();
    });

    it('should reject the retired ADMIN type with an employee profile', async () => {
      prisma.userType.findFirst.mockResolvedValue({
        id: 'ut-admin',
        code: 'ADMIN',
        status: RecordStatus.ACTIVE,
      });
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        services.userCreateService.create(
          {
            userType: 'ADMIN',
            name: 'General Admin',
            email: 'admin@example.com',
            profile: { designation: 'Illegal for admin' },
          } as unknown as CreateUserDto,
          'sa-id',
          'SUPER_ADMIN',
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('create - Super Admin & Admin Create Employee', () => {
    it('should allow Super Admin to create an Employee with employee profile atomically', async () => {
      prisma.userType.findFirst.mockResolvedValue({
        id: 'ut-emp',
        code: 'EMPLOYEE',
        status: RecordStatus.ACTIVE,
      });
      prisma.user.findUnique
        .mockResolvedValueOnce(null) // email check
        .mockResolvedValueOnce(null) // phone check
        .mockResolvedValueOnce({
          // findCreatedUserDetails
          id: 'u-emp-1',
          userCode: 'EMP001',
          name: 'Rahul Kumar',
          email: 'rahul@example.com',
          phone: '+919876543210',
          status: 'ACTIVE',
          userType: { id: 'ut-emp', code: 'EMPLOYEE', name: 'Employee' },
          employeeProfile: {
            designation: 'Developer',
          },
          clientProfile: null,
          userRoles: [],
          departments: [],
          createdAt: new Date(),
        });

      prisma.employeeProfile.findUnique.mockResolvedValue(null);
      userCodeService.generateNextCode.mockResolvedValue('EMP001');

      prisma.user.create.mockResolvedValue({
        id: 'u-emp-1',
        userCode: 'EMP001',
        email: 'rahul@example.com',
        name: 'Rahul Kumar',
      });

      const result = await services.userCreateService.create(
        {
          userType: 'EMPLOYEE',
          name: 'Rahul Kumar',
          email: 'rahul@example.com',
          phone: '+919876543210',
          profile: {
            designation: 'Developer',
          },
        },
        'sa-id',
        'SUPER_ADMIN',
      );

      expect(result).toBeDefined();
      expect(result?.userCode).toBe('EMP001');
      expect(prisma.employeeProfile.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 'u-emp-1',
          designation: 'Developer',
        }),
      });
    });

    it('should allow Admin to create an Employee account', async () => {
      allowScope(prisma, 'users.create');
      prisma.userType.findFirst.mockResolvedValue({
        id: 'ut-emp',
        code: 'EMPLOYEE',
        status: RecordStatus.ACTIVE,
      });
      prisma.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'u-emp-2',
          userCode: 'EMP002',
          name: 'Suresh',
          email: 'suresh@example.com',
          userType: { code: 'EMPLOYEE' },
          employeeProfile: { designation: 'QA' },
          clientProfile: null,
          userRoles: [],
          departments: [],
        });

      userCodeService.generateNextCode.mockResolvedValue('EMP002');
      prisma.user.create.mockResolvedValue({
        id: 'u-emp-2',
        userCode: 'EMP002',
        email: 'suresh@example.com',
      });

      const result = await services.userCreateService.create(
        {
          userType: 'EMPLOYEE',
          name: 'Suresh',
          email: 'suresh@example.com',
          profile: { designation: 'QA' },
        },
        'admin-id',
        'EMPLOYEE',
      );

      expect(result).toBeDefined();
      expect(result?.userCode).toBe('EMP002');
    });

    it('should reject EMPLOYEE creation when profile is missing', async () => {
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
            name: 'Rahul Kumar',
            email: 'rahul@example.com',
          },
          'sa-id',
          'SUPER_ADMIN',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject non-existent reportingToId', async () => {
      prisma.userType.findFirst.mockResolvedValue({
        id: 'ut-emp',
        code: 'EMPLOYEE',
        status: RecordStatus.ACTIVE,
      });
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.employeeProfile.findUnique.mockResolvedValue(null);
      prisma.user.findFirst.mockResolvedValue(null);

      await expect(
        services.userCreateService.create(
          {
            userType: 'EMPLOYEE',
            name: 'Rahul Kumar',
            email: 'rahul@example.com',
            profile: { reportingToId: 'non-existent-manager' },
          },
          'sa-id',
          'SUPER_ADMIN',
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
