import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { createUsersServiceFixture, allowScope } from './utils/user-test-fixture.util';

describe('UsersService - Stage 1 & Stage 2', () => {
  let services: Awaited<ReturnType<typeof createUsersServiceFixture>>['services'];
  let prisma: any;
  let auditService: any;

  beforeEach(async () => {
    ({ services, prisma, auditService } = await createUsersServiceFixture());
  });

  // ==========================================
  // STAGE 2: USER DETAILS TESTS
  // ==========================================
  describe('findOne - User Details Endpoint', () => {
    it('should return complete user details including profiles, roles, and departments', async () => {
      prisma.user.findFirst.mockResolvedValue({
        id: 'u-emp-10',
        userCode: 'EMP010',
        name: 'Developer One',
        email: 'dev@example.com',
        phone: '+919876543210',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        userType: { id: 'ut-1', code: 'EMPLOYEE', name: 'Employee' },
        profileMedia: null,
        employeeProfile: {
          designation: 'Frontend Engineer',
          reportingToId: null,
        },
        clientProfile: null,
        userRoles: [
          { role: { id: 'r1', code: 'DEVELOPER', name: 'Developer' } },
        ],
        departments: [
          {
            department: {
              id: 'd1',
              code: 'DEVELOPMENT',
              name: 'Development',
            },
            isPrimary: true,
          },
        ],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const user = await services.userReadService.findOne('u-emp-10', 'sa-id', 'SUPER_ADMIN');

      expect(user).toBeDefined();
      expect(user.userCode).toBe('EMP010');
      expect((user.profile as any)?.designation).toBe('Frontend Engineer');
      expect(user.roles).toHaveLength(1);
      expect(user.departments).toHaveLength(1);
      expect(user.emailVerified).toBe(true);
    });

    it('should return 404 for deleted or non-existent user IDs', async () => {
      prisma.user.findFirst.mockResolvedValue(null);

      await expect(
        services.userReadService.findOne('non-existent-id', 'sa-id', 'SUPER_ADMIN'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should prevent ordinary Admin from accessing Super Admin account details (returns 404)', async () => {
      allowScope(prisma, 'users.view');
      // If user is Super Admin
      prisma.user.findFirst.mockResolvedValue({
        id: 'sa-target',
        userType: { code: 'SUPER_ADMIN' },
      });

      await expect(
        services.userReadService.findOne('sa-target', 'admin-id', 'EMPLOYEE'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ==========================================
  // STAGE 2: USER UPDATE TESTS
  // ==========================================
  describe('update - Permitted Partial Updates', () => {
    it('should update common user fields (name, phone) and record audit log', async () => {
      prisma.user.findFirst.mockResolvedValue({
        id: 'u-up-1',
        name: 'Old Name',
        phone: '+919876543210',
        userType: { code: 'EMPLOYEE' },
        employeeProfile: { designation: 'Dev' },
      });

      prisma.user.findUnique.mockResolvedValue(null); // phone uniqueness check
      prisma.user.update.mockResolvedValue({ id: 'u-up-1' });

      // Mock findOne for response
      prisma.user.findFirst.mockResolvedValueOnce({
        id: 'u-up-1',
        name: 'New Name',
        phone: '+919876543211',
        userType: { code: 'EMPLOYEE' },
        employeeProfile: { designation: 'Dev' },
        userRoles: [],
        departments: [],
      });

      await services.userUpdateService.update(
        'u-up-1',
        {
          name: 'New Name',
          phone: '+919876543211',
        },
        'sa-id',
        'SUPER_ADMIN',
      );

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u-up-1' },
        data: expect.objectContaining({
          name: 'New Name',
          phone: '+919876543211',
          updatedBy: 'sa-id',
        }),
      });
      expect(auditService.logAudit).toHaveBeenCalled();
    });

    it('should update employee profile fields atomically', async () => {
      prisma.user.findFirst.mockResolvedValue({
        id: 'u-emp-up',
        userType: { code: 'EMPLOYEE' },
        employeeProfile: { designation: 'Junior Dev' },
      });

      prisma.employeeProfile.upsert.mockResolvedValue({});

      // Mock findOne return
      prisma.user.findFirst.mockResolvedValueOnce({
        id: 'u-emp-up',
        userType: { code: 'EMPLOYEE' },
        employeeProfile: { designation: 'Senior Dev' },
        userRoles: [],
        departments: [],
      });

      await services.userUpdateService.update(
        'u-emp-up',
        {
          profile: {
            designation: 'Senior Dev',
            notes: 'Promoted',
          },
        },
        'sa-id',
        'SUPER_ADMIN',
      );

      expect(prisma.employeeProfile.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'u-emp-up' },
          update: expect.objectContaining({
            designation: 'Senior Dev',
            notes: 'Promoted',
          }),
        }),
      );
    });

    it('should reject self-reporting relationship (reportingToId === id)', async () => {
      prisma.user.findFirst.mockResolvedValue({
        id: 'u-self',
        userType: { code: 'EMPLOYEE' },
        employeeProfile: {},
      });

      await expect(
        services.userUpdateService.update(
          'u-self',
          {
            profile: {
              reportingToId: 'u-self',
            },
          },
          'sa-id',
          'SUPER_ADMIN',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should forbid Admin from modifying Super Admin account', async () => {
      prisma.user.findFirst.mockResolvedValue({
        id: 'sa-target',
        userType: { code: 'SUPER_ADMIN' },
      });

      await expect(
        services.userUpdateService.update(
          'sa-target',
          { name: 'Hacked Super Admin' },
          'admin-id',
          'EMPLOYEE',
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject profile updates incompatible with user type (e.g. profile for ADMIN)', async () => {
      prisma.user.findFirst.mockResolvedValue({
        id: 'admin-target',
        userType: { code: 'ADMIN' },
      });

      await expect(
        services.userUpdateService.update(
          'admin-target',
          { profile: { companyName: 'Illegal' } },
          'sa-id',
          'SUPER_ADMIN',
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
