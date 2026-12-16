import { BadRequestException, ForbiddenException } from '@nestjs/common';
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
  // STAGE 3: STATUS MANAGEMENT & DEACTIVATION
  // ==========================================
  describe('updateStatus - Account Activation / Deactivation', () => {
    it('should allow Super Admin to deactivate an Employee and revoke active sessions', async () => {
      prisma.user.findFirst.mockResolvedValueOnce({
        id: 'u-emp-1',
        status: RecordStatus.ACTIVE,
        userType: { code: 'EMPLOYEE' },
      });

      prisma.user.findFirst.mockResolvedValueOnce({ id: 'u-emp-1' });
      prisma.user.findFirst.mockResolvedValueOnce({
        id: 'u-emp-1',
        status: RecordStatus.INACTIVE,
        userType: { code: 'EMPLOYEE' },
        userRoles: [],
        departments: [],
      });

      await services.userLifecycleService.updateStatus(
        'u-emp-1',
        { status: RecordStatus.INACTIVE, reason: 'Employee left company' },
        'sa-id',
        'SUPER_ADMIN',
      );

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u-emp-1' },
        data: expect.objectContaining({
          status: RecordStatus.INACTIVE,
          updatedBy: 'sa-id',
        }),
      });

      expect(prisma.userSession.updateMany).toHaveBeenCalledWith({
        where: { userId: 'u-emp-1', status: 'ACTIVE' },
        data: expect.objectContaining({
          status: 'REVOKED',
          revokedAt: expect.any(Date),
        }),
      });

      expect(auditService.logAudit).toHaveBeenCalled();
    });

    it('should allow Super Admin to deactivate an employee with the Admin role', async () => {
      prisma.user.findFirst.mockResolvedValueOnce({
        id: 'u-admin-1',
        status: RecordStatus.ACTIVE,
        userType: { code: 'EMPLOYEE' },
      });

      prisma.user.findFirst.mockResolvedValueOnce({ id: 'u-admin-1' });
      prisma.user.findFirst.mockResolvedValueOnce({
        id: 'u-admin-1',
        status: RecordStatus.INACTIVE,
        userType: { code: 'EMPLOYEE' },
        userRoles: [{ role: { id: "r-admin", code: "ADMIN", name: "Admin" } }],
        departments: [],
      });

      await services.userLifecycleService.updateStatus(
        'u-admin-1',
        { status: RecordStatus.INACTIVE },
        'sa-id',
        'SUPER_ADMIN',
      );

      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'u-admin-1' },
          data: expect.objectContaining({ status: RecordStatus.INACTIVE }),
        }),
      );
    });

    it('should forbid Admin from changing Super Admin status', async () => {
      prisma.user.findFirst.mockResolvedValue({
        id: 'sa-target',
        status: RecordStatus.ACTIVE,
        userType: { code: 'SUPER_ADMIN' },
      });

      await expect(
        services.userLifecycleService.updateStatus(
          'sa-target',
          { status: RecordStatus.INACTIVE },
          'admin-id',
          'EMPLOYEE',
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject self-deactivation', async () => {
      prisma.user.findFirst.mockResolvedValue({
        id: 'self-id',
        status: RecordStatus.ACTIVE,
        userType: { code: 'EMPLOYEE' },
      });

      await expect(
        services.userLifecycleService.updateStatus(
          'self-id',
          { status: RecordStatus.INACTIVE },
          'self-id',
          'SUPER_ADMIN',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject redundant status transition (e.g. already ACTIVE)', async () => {
      prisma.user.findFirst.mockResolvedValue({
        id: 'u-emp-1',
        status: RecordStatus.ACTIVE,
        userType: { code: 'EMPLOYEE' },
      });

      await expect(
        services.userLifecycleService.updateStatus(
          'u-emp-1',
          { status: RecordStatus.ACTIVE },
          'sa-id',
          'SUPER_ADMIN',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should prevent deactivating the last active Super Admin account', async () => {
      prisma.user.findFirst.mockResolvedValue({
        id: 'sa-1',
        status: RecordStatus.ACTIVE,
        userType: { code: 'SUPER_ADMIN' },
      });

      prisma.user.count.mockResolvedValue(1);

      await expect(
        services.userLifecycleService.updateStatus(
          'sa-1',
          { status: RecordStatus.INACTIVE },
          'sa-id-different',
          'SUPER_ADMIN',
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ==========================================
  // STAGE 3: SOFT DELETION TESTS
  // ==========================================
  describe('remove - Soft Deletion', () => {
    it('should soft-delete an eligible user, deactivate them, and revoke active sessions', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: 'u-emp-del' });
      prisma.user.findUnique.mockResolvedValue({
        id: 'u-emp-del',
        name: 'Del User',
        userCode: 'EMP099',
        deletedAt: null,
        status: RecordStatus.ACTIVE,
        userType: { code: 'EMPLOYEE' },
      });

      const result = await services.userLifecycleService.remove(
        'u-emp-del',
        'sa-id',
        'SUPER_ADMIN',
      );

      expect(result.message).toBe('User deleted successfully.');
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u-emp-del' },
        data: expect.objectContaining({
          deletedAt: expect.any(Date),
          deletedBy: 'sa-id',
          status: RecordStatus.INACTIVE,
        }),
      });

      expect(prisma.userSession.updateMany).toHaveBeenCalledWith({
        where: { userId: 'u-emp-del', status: 'ACTIVE' },
        data: expect.objectContaining({
          status: 'REVOKED',
          revokedAt: expect.any(Date),
        }),
      });

      expect(auditService.logAudit).toHaveBeenCalled();
    });

    it('should forbid Admin from deleting Super Admin account', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'sa-target',
        deletedAt: null,
        userType: { code: 'SUPER_ADMIN' },
      });

      await expect(
        services.userLifecycleService.remove('sa-target', 'admin-id', 'EMPLOYEE'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject self-deletion', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: 'sa-self' });
      prisma.user.findUnique.mockResolvedValue({
        id: 'sa-self',
        deletedAt: null,
        userType: { code: 'SUPER_ADMIN' },
      });

      await expect(
        services.userLifecycleService.remove('sa-self', 'sa-self', 'SUPER_ADMIN'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should prevent deleting the last active Super Admin', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: 'sa-1' });
      prisma.user.findUnique.mockResolvedValue({
        id: 'sa-1',
        deletedAt: null,
        userType: { code: 'SUPER_ADMIN' },
      });

      prisma.user.count.mockResolvedValue(1);

      await expect(
        services.userLifecycleService.remove('sa-1', 'sa-different', 'SUPER_ADMIN'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject duplicate deletion (already soft-deleted)', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'already-del',
        deletedAt: new Date(),
        userType: { code: 'EMPLOYEE' },
      });

      await expect(
        services.userLifecycleService.remove('already-del', 'sa-id', 'SUPER_ADMIN'),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
