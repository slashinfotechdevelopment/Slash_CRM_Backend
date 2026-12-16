import { Injectable, BadRequestException, ForbiddenException, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { UpdateUserStatusDto } from '../dto/update-user-status.dto';
import { AuditAction, RecordStatus, SessionStatus } from '../../../generated/prisma/enums';
import { UserScopeService } from './user-scope.service';
import { UserAdminProtectionRepository } from '../repositories/user-admin-protection.repository';
import { UserReadService } from './user-read.service';

@Injectable()
export class UserLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly userScopeService: UserScopeService,
    private readonly userAdminProtectionRepository: UserAdminProtectionRepository,
    private readonly userReadService: UserReadService,
  ) {}

  /**
   * Updates a user's operational status (ACTIVE / INACTIVE).
   * Automatically revokes all active sessions and refresh tokens upon deactivation.
   */
  async updateStatus(id: string, dto: UpdateUserStatusDto, actorUserId?: string, actorUserType?: string) {
    const targetUser = await this.prisma.user.findFirst({
      where: { id, deletedAt: null, authenticationRetiredAt: null },
      include: { userType: true },
    });

    if (!targetUser) {
      throw new NotFoundException(`User with ID '${id}' not found.`);
    }

    if (
      actorUserType !== 'SUPER_ADMIN' &&
      targetUser.userType?.code === 'SUPER_ADMIN'
    ) {
      throw new ForbiddenException(
        'Only Super Admins are permitted to change Super Admin account status.',
      );
    }

    await this.userScopeService.requireTargetScope(actorUserId, actorUserType, 'users.update', id, false);

    if (actorUserId === targetUser.id && dto.status === RecordStatus.INACTIVE) {
      throw new BadRequestException('Self-deactivation is not permitted.');
    }

    if (targetUser.status === dto.status) {
      throw new BadRequestException(`User account is already ${dto.status}.`);
    }

    await this.prisma.$transaction(async (tx) => {
      // If deactivating a Super Admin, enforce concurrency-safe protection
      if (
        targetUser.userType?.code === 'SUPER_ADMIN' &&
        dto.status === RecordStatus.INACTIVE
      ) {
        await this.userAdminProtectionRepository.assertNotLastActiveSuperAdmin(
          tx,
          targetUser.id,
          'deactivate',
        );
      }

      // Update user status
      await tx.user.update({
        where: { id },
        data: {
          status: dto.status,
          updatedBy: actorUserId || null,
        },
      });

      // If deactivating, immediately revoke all active sessions
      if (dto.status === RecordStatus.INACTIVE) {
        await tx.userSession.updateMany({
          where: {
            userId: targetUser.id,
            status: SessionStatus.ACTIVE,
          },
          data: {
            status: SessionStatus.REVOKED,
            revokedAt: new Date(),
          },
        });
      }
    });

    // Audit logging
    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.UPDATE,
      module: 'users',
      entityType: 'User',
      entityId: id,
      oldValues: { status: targetUser.status },
      newValues: { status: dto.status, reason: dto.reason || null },
    });

    await this.auditService.logActivity({
      actorUserId,
      action:
        dto.status === RecordStatus.ACTIVE
          ? 'USER_ACTIVATED'
          : 'USER_DEACTIVATED',
      module: 'users',
      entityType: 'User',
      entityId: id,
      description: `User '${targetUser.name}' (${targetUser.userCode}) status changed to ${dto.status}.${dto.reason ? ` Reason: ${dto.reason}` : ''}`,
    });

    return this.userReadService.findOne(id, actorUserId, actorUserType);
  }

  /**
   * Soft-deletes a user account.
   * Excludes the record from normal queries and immediately revokes all active sessions.
   */
  async remove(id: string, actorUserId?: string, actorUserType?: string) {
    const targetUser = await this.prisma.user.findUnique({
      where: { id },
      include: { userType: true },
    });

    if (!targetUser) {
      throw new NotFoundException(`User with ID '${id}' not found.`);
    }

    if (targetUser.deletedAt !== null) {
      throw new BadRequestException('User account is already deleted.');
    }

    if (
      actorUserType !== 'SUPER_ADMIN' &&
      targetUser.userType?.code === 'SUPER_ADMIN'
    ) {
      throw new ForbiddenException(
        'Only Super Admins are permitted to delete Super Admin accounts.',
      );
    }

    await this.userScopeService.requireTargetScope(actorUserId, actorUserType, 'users.delete', id, false);

    if (actorUserId === targetUser.id) {
      throw new BadRequestException('Self-deletion is not permitted.');
    }

    await this.prisma.$transaction(async (tx) => {
      // If deleting a Super Admin, enforce concurrency-safe protection
      if (targetUser.userType?.code === 'SUPER_ADMIN') {
        await this.userAdminProtectionRepository.assertNotLastActiveSuperAdmin(tx, targetUser.id, 'delete');
      }

      // Soft delete user record and deactivate
      await tx.user.update({
        where: { id },
        data: {
          deletedAt: new Date(),
          deletedBy: actorUserId || null,
          status: RecordStatus.INACTIVE,
        },
      });

      // Revoke all active sessions
      await tx.userSession.updateMany({
        where: {
          userId: targetUser.id,
          status: SessionStatus.ACTIVE,
        },
        data: {
          status: SessionStatus.REVOKED,
          revokedAt: new Date(),
        },
      });
    });

    // Audit log
    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.DELETE,
      module: 'users',
      entityType: 'User',
      entityId: id,
      oldValues: {
        status: targetUser.status,
        deletedAt: null,
      },
      newValues: {
        status: RecordStatus.INACTIVE,
        deletedAt: new Date(),
        deletedBy: actorUserId || null,
      },
    });

    await this.auditService.logActivity({
      actorUserId,
      action: 'USER_DELETED',
      module: 'users',
      entityType: 'User',
      entityId: id,
      description: `User '${targetUser.name}' (${targetUser.userCode}) was soft-deleted.`,
    });

    return {
      message: 'User deleted successfully.',
    };
  }

  /**
   * Restores a previously soft-deleted user account.
   * Verifies email, phone, and employee number uniqueness before restoring.
   */
  async restore(idOrIdentifier: string, actorUserId?: string, actorUserType?: string) {
    const trimmed = idOrIdentifier ? idOrIdentifier.trim() : '';
    if (!trimmed) {
      throw new BadRequestException(
        'User ID, employee code, or email identifier is required.',
      );
    }

    // 1. Attempt lookup by exact CUID first
    let targetUser = await this.prisma.user.findUnique({
      where: { id: trimmed },
      include: {
        userType: true,
        employeeProfile: true,
      },
    });

    // 2. Fallback: lookup by employee code (userCode) or email

    if (!targetUser) {
      targetUser = await this.prisma.user.findFirst({
        where: {
          OR: [
            { userCode: trimmed },
            { email: trimmed.toLowerCase() },
          ],
        },
        include: {
          userType: true,
          employeeProfile: true,
        },
      });
    }

    if (!targetUser) {
      throw new NotFoundException(
        `User with identifier '${trimmed}' (ID, Employee Code, or Email) not found.`,
      );
    }

    if (targetUser?.authenticationRetiredAt)
      throw new ForbiddenException('Retired authentication cannot be restored.');

    const id = targetUser.id;

    if (targetUser.deletedAt === null) {
      throw new BadRequestException('User account is not deleted.');
    }

    if (
      actorUserType !== 'SUPER_ADMIN' &&
      targetUser.userType?.code === 'SUPER_ADMIN'
    ) {
      throw new ForbiddenException(
        'Only Super Admins are permitted to restore Super Admin accounts.',
      );
    }

    await this.userScopeService.requireTargetScope(actorUserId, actorUserType, 'users.delete', targetUser.id, true);

    // Verify email uniqueness against other active non-deleted users
    const existingEmail = await this.prisma.user.findFirst({
      where: {
        email: targetUser.email,
        deletedAt: null,
        id: { not: id },
      },
    });

    if (existingEmail) {
      throw new ConflictException(
        `Cannot restore user: email '${targetUser.email}' is currently in use by an active account.`,
      );
    }

    // Verify phone uniqueness (if phone is set)
    if (targetUser.phone) {
      const existingPhone = await this.prisma.user.findFirst({
        where: {
          phone: targetUser.phone,
          deletedAt: null,
          id: { not: id },
        },
      });

      if (existingPhone) {
        throw new ConflictException(
          `Cannot restore user: phone number '${targetUser.phone}' is currently in use by an active account.`,
        );
      }
    }

    // Restore user atomically
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          deletedAt: null,
          deletedBy: null,
          updatedBy: actorUserId || null,
          status: RecordStatus.ACTIVE,
        },
      });
    });

    // Audit log
    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.RESTORE,
      module: 'users',
      entityType: 'User',
      entityId: id,
      oldValues: {
        deletedAt: targetUser.deletedAt,
        deletedBy: targetUser.deletedBy,
        status: targetUser.status,
      },
      newValues: {
        deletedAt: null,
        deletedBy: null,
        status: RecordStatus.ACTIVE,
      },
    });

    await this.auditService.logActivity({
      actorUserId,
      action: 'USER_RESTORED',
      module: 'users',
      entityType: 'User',
      entityId: id,
      description: `User '${targetUser.name}' (${targetUser.userCode}) was restored.`,
    });

    return this.userReadService.findOne(id, actorUserId, actorUserType);
  }
}
