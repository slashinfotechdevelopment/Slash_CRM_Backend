import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { RecordStatus } from '../../generated/prisma/enums';
import { createUsersServiceFixture } from './utils/user-test-fixture.util';

describe('UsersService - Stage 1 & Stage 2', () => {
  let services: Awaited<ReturnType<typeof createUsersServiceFixture>>['services'];
  let prisma: any;
  let auditService: any;

  beforeEach(async () => {
    ({ services, prisma, auditService } = await createUsersServiceFixture());
  });

  // ==========================================
  // STAGE 3: USER RESTORATION TESTS
  // ==========================================
  describe('restore - User Restoration', () => {
    it('should restore a soft-deleted user and clear deletedAt / deletedBy', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'u-restorable',
        email: 'restorable@example.com',
        phone: '+919876543299',
        deletedAt: new Date(),
        deletedBy: 'sa-id',
        status: RecordStatus.INACTIVE,
        userType: { code: 'EMPLOYEE' },
        employeeProfile: null,
        clientProfile: null,
      });

      prisma.user.findFirst
        .mockResolvedValueOnce({ id: 'u-restorable' })
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null);

      prisma.user.findFirst.mockResolvedValueOnce({
        id: 'u-restorable',
        email: 'restorable@example.com',
        deletedAt: null,
        status: RecordStatus.ACTIVE,
        userType: { code: 'EMPLOYEE' },
        userRoles: [],
        departments: [],
      });

      await services.userLifecycleService.restore(
        'u-restorable',
        'sa-id',
        'SUPER_ADMIN',
      );

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u-restorable' },
        data: expect.objectContaining({
          deletedAt: null,
          deletedBy: null,
          updatedBy: 'sa-id',
          status: RecordStatus.ACTIVE,
        }),
      });

      expect(auditService.logAudit).toHaveBeenCalled();
    });

    it('should reject restoration of an active non-deleted user', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'active-user',
        deletedAt: null,
        userType: { code: 'EMPLOYEE' },
      });

      await expect(
        services.userLifecycleService.restore('active-user', 'sa-id', 'SUPER_ADMIN'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should forbid Admin from restoring a Super Admin account', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'sa-deleted',
        deletedAt: new Date(),
        userType: { code: 'SUPER_ADMIN' },
      });

      await expect(
        services.userLifecycleService.restore('sa-deleted', 'admin-id', 'EMPLOYEE'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject restoration if email is in use by another active user (HTTP 409)', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'u-email-conflict',
        email: 'taken@example.com',
        deletedAt: new Date(),
        userType: { code: 'EMPLOYEE' },
      });

      prisma.user.findFirst.mockResolvedValueOnce({ id: 'u-email-conflict' });
      prisma.user.findFirst.mockResolvedValueOnce({
        id: 'other-user',
        email: 'taken@example.com',
      });

      await expect(
        services.userLifecycleService.restore('u-email-conflict', 'sa-id', 'SUPER_ADMIN'),
      ).rejects.toThrow(ConflictException);
    });

    it('should restore a soft-deleted user by userCode or email', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);
      prisma.user.findFirst.mockResolvedValueOnce({
        id: 'u-emp049',
        userCode: 'EMP049',
        email: 'emp049@example.com',
        phone: null,
        deletedAt: new Date(),
        deletedBy: 'sa-id',
        status: RecordStatus.INACTIVE,
        userType: { code: 'EMPLOYEE' },
        employeeProfile: null,
        clientProfile: null,
      });

      prisma.user.findFirst.mockResolvedValueOnce({ id: 'u-emp049' });
      prisma.user.findFirst.mockResolvedValueOnce(null);
      prisma.user.findFirst.mockResolvedValueOnce({
        id: 'u-emp049',
        userCode: 'EMP049',
        email: 'emp049@example.com',
        deletedAt: null,
        status: RecordStatus.ACTIVE,
        userType: { code: 'EMPLOYEE' },
        userRoles: [],
        departments: [],
      });

      await services.userLifecycleService.restore('EMP049', 'sa-id', 'SUPER_ADMIN');

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u-emp049' },
        data: expect.objectContaining({
          deletedAt: null,
          status: RecordStatus.ACTIVE,
        }),
      });
    });
  });
});
