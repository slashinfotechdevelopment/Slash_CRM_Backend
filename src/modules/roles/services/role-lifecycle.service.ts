import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { CreateRoleDto } from '../dto/create-role.dto';
import { UpdateRoleDto } from '../dto/update-role.dto';
import { AuditAction, DataScope, RecordStatus } from '../../../generated/prisma/enums';
import { RoleDelegationService } from './role-delegation.service';
import { RoleQueryRepository } from '../repositories/role-query.repository';

@Injectable()
export class RoleLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly roleDelegationService: RoleDelegationService,
    private readonly roleQueryRepository: RoleQueryRepository,
  ) {}

  /**
   * Creates a new custom role with optional initial permissions.
   */
  async create(
    dto: CreateRoleDto,
    actorUserId?: string,
    actorUserType?: string,
  ) {
    const existing = await this.prisma.role.findUnique({
      where: { code: dto.code },
    });

    if (existing) {
      throw new ConflictException(
        `Role with code '${dto.code}' already exists.`,
      );
    }

    // Validate permission IDs if provided
    if (dto.permissions && dto.permissions.length > 0) {
      const permIds = dto.permissions.map((p) => p.permissionId);
      const activeCount = await this.prisma.permission.count({
        where: { id: { in: permIds }, status: RecordStatus.ACTIVE },
      });

      if (activeCount !== permIds.length) {
        throw new BadRequestException(
          'One or more specified permission IDs are invalid or inactive.',
        );
      }

      // Enforce delegation authority
      await this.roleDelegationService.validateDelegationAuthority(permIds, actorUserId, actorUserType);
    }

    const role = await this.prisma.$transaction(async (tx) => {
      const createdRole = await tx.role.create({
        data: {
          code: dto.code,
          name: dto.name,
          description: dto.description || null,
          isSystem: false,
          status: RecordStatus.ACTIVE,
        },
      });

      if (dto.permissions && dto.permissions.length > 0) {
        for (const p of dto.permissions) {
          await tx.rolePermission.create({
            data: {
              roleId: createdRole.id,
              permissionId: p.permissionId,
              dataScope: p.dataScope || DataScope.ALL,
            },
          });
        }
      }

      return createdRole;
    });

    const fullRole = await this.roleQueryRepository.findOne(role.id);

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.CREATE,
      module: 'roles',
      entityType: 'Role',
      entityId: role.id,
      newValues: fullRole,
    });

    return fullRole;
  }

  /**
   * Updates role name, description, or status.
   * Protects system roles: only Super Admin can modify system roles.
   */
  async update(
    id: string,
    dto: UpdateRoleDto,
    actorUserId?: string,
    actorUserType?: string,
  ) {
    const existing = await this.roleQueryRepository.findOne(id);

    // System role protection
    if (existing.isSystem && actorUserType !== 'SUPER_ADMIN') {
      throw new ForbiddenException(
        'Only Super Admin can modify protected system roles.',
      );
    }

    // Super Admin deactivation protection
    if (existing.code === 'SUPER_ADMIN' && dto.status === RecordStatus.INACTIVE) {
      throw new ForbiddenException(
        'The protected Super Admin role cannot be deactivated.',
      );
    }

    const updated = await this.prisma.role.update({
      where: { id },
      data: {
        name: dto.name !== undefined ? dto.name : existing.name,
        description:
          dto.description !== undefined ? dto.description : existing.description,
        status: dto.status !== undefined ? dto.status : existing.status,
      },
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.UPDATE,
      module: 'roles',
      entityType: 'Role',
      entityId: id,
      oldValues: existing,
      newValues: updated,
    });

    return updated;
  }

  /**
   * Soft deletes a role after safety checks.
   */
  async remove(
    id: string,
    actorUserId?: string,
    _actorUserType?: string,
  ) {
    const existing = await this.roleQueryRepository.findOne(id);

    if (existing.isSystem) {
      throw new BadRequestException(
        `Cannot delete role '${existing.name}' because it is a protected system role.`,
      );
    }

    // Check if any active user is assigned to this role
    const activeUsersCount = await this.prisma.userRole.count({
      where: {
        roleId: id,
        user: {
          status: RecordStatus.ACTIVE,
          deletedAt: null,
        },
      },
    });

    if (activeUsersCount > 0) {
      throw new BadRequestException(
        `Cannot delete role '${existing.name}' because it is currently assigned to ${activeUsersCount} active user(s). Please reassign them first.`,
      );
    }

    const now = new Date();
    await this.prisma.role.update({
      where: { id },
      data: {
        deletedAt: now,
        status: RecordStatus.INACTIVE,
      },
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.DELETE,
      module: 'roles',
      entityType: 'Role',
      entityId: id,
      oldValues: existing,
    });

    return { message: `Role '${existing.name}' soft deleted successfully.` };
  }

  /**
   * Restores a soft-deleted custom role.
   * Restricted to Super Admin.
   */
  async restore(
    id: string,
    actorUserId?: string,
    actorUserType?: string,
  ) {
    if (actorUserType !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Only Super Admin can restore roles.');
    }

    const role = await this.roleQueryRepository.findOne(id, true);

    if (!role.deletedAt) {
      throw new BadRequestException(`Role '${role.name}' is not deleted.`);
    }

    if (role.isSystem) {
      throw new BadRequestException(
        'Protected system roles cannot be restored through this endpoint.',
      );
    }

    const restored = await this.prisma.role.update({
      where: { id },
      data: {
        deletedAt: null,
        status: RecordStatus.ACTIVE,
      },
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.RESTORE,
      module: 'roles',
      entityType: 'Role',
      entityId: id,
      newValues: restored,
    });

    return restored;
  }
}
