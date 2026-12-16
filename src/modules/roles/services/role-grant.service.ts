import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { AssignPermissionsDto } from '../dto/assign-permissions.dto';
import { PermissionAssignmentItemDto } from '../dto/permission-assignment-item.dto';
import { AuditAction, DataScope, RecordStatus } from '../../../generated/prisma/enums';
import { RoleQueryRepository } from '../repositories/role-query.repository';
import { RoleDelegationService } from './role-delegation.service';

@Injectable()
export class RoleGrantService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly roleQueryRepository: RoleQueryRepository,
    private readonly roleDelegationService: RoleDelegationService,
  ) {}

  /**
   * Replaces all permissions for a role in an atomic transaction.
   * Enforces delegation authority: non-Super Admin callers can only assign
   * permissions they themselves possess.
   */
  async replacePermissions(
    id: string,
    dto: AssignPermissionsDto,
    actorUserId?: string,
    actorUserType?: string,
  ) {
    const role = await this.roleQueryRepository.findOne(id);

    if (role.code === 'SUPER_ADMIN') {
      throw new ForbiddenException(
        'Super Admin role permissions are system-defined and cannot be manually replaced.',
      );
    }

    // Validate permission IDs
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

    await this.prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({
        where: { roleId: id },
      });

      for (const p of dto.permissions) {
        await tx.rolePermission.create({
          data: {
            roleId: id,
            permissionId: p.permissionId,
            dataScope: p.dataScope || DataScope.ALL,
          },
        });
      }
    });

    const updatedRole = await this.roleQueryRepository.findOne(id);

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.PERMISSION_CHANGE,
      module: 'roles',
      entityType: 'Role',
      entityId: id,
      newValues: { assignedPermissionsCount: dto.permissions.length },
    });

    return updatedRole;
  }

  /**
   * Adds or updates a single permission on a role.
   * Enforces delegation authority for non-Super Admin callers.
   */
  async addPermission(
    id: string,
    dto: PermissionAssignmentItemDto,
    actorUserId?: string,
    actorUserType?: string,
  ) {
    const role = await this.roleQueryRepository.findOne(id);

    const permission = await this.prisma.permission.findUnique({
      where: { id: dto.permissionId },
    });

    if (!permission || permission.status !== RecordStatus.ACTIVE) {
      throw new BadRequestException('Invalid or inactive permission ID.');
    }

    // Enforce delegation authority
    await this.roleDelegationService.validateDelegationAuthority(
      [dto.permissionId],
      actorUserId,
      actorUserType,
    );

    await this.prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: id,
          permissionId: dto.permissionId,
        },
      },
      update: {
        dataScope: dto.dataScope || DataScope.ALL,
      },
      create: {
        roleId: id,
        permissionId: dto.permissionId,
        dataScope: dto.dataScope || DataScope.ALL,
      },
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.PERMISSION_CHANGE,
      module: 'roles',
      entityType: 'RolePermission',
      entityId: `${id}_${dto.permissionId}`,
      newValues: {
        roleCode: role.code,
        permissionCode: permission.code,
        dataScope: dto.dataScope,
      },
    });

    return this.getRolePermissions(id);
  }

  /**
   * Removes a single permission from a role.
   */
  async removePermission(
    id: string,
    permissionId: string,
    actorUserId?: string,
    _actorUserType?: string,
  ) {
    const role = await this.roleQueryRepository.findOne(id);

    if (role.code === 'SUPER_ADMIN') {
      throw new ForbiddenException(
        'Permissions cannot be removed from the Super Admin role.',
      );
    }

    const existing = await this.prisma.rolePermission.findUnique({
      where: {
        roleId_permissionId: {
          roleId: id,
          permissionId,
        },
      },
    });

    if (!existing) {
      throw new NotFoundException('Permission is not assigned to this role.');
    }

    await this.prisma.rolePermission.delete({
      where: {
        roleId_permissionId: {
          roleId: id,
          permissionId,
        },
      },
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.PERMISSION_CHANGE,
      module: 'roles',
      entityType: 'RolePermission',
      entityId: `${id}_${permissionId}`,
      oldValues: existing,
    });

    return { message: 'Permission removed from role successfully.' };
  }

  /**
   * Gets all permissions assigned to a role.
   */
  async getRolePermissions(id: string) {
    await this.roleQueryRepository.findOne(id);

    const assignments = await this.prisma.rolePermission.findMany({
      where: { roleId: id },
      include: {
        permission: true,
      },
      orderBy: { permission: { module: 'asc' } },
    });

    return assignments.map((rp) => ({
      permissionId: rp.permissionId,
      code: rp.permission.code,
      name: rp.permission.name,
      module: rp.permission.module,
      action: rp.permission.action,
      dataScope: rp.dataScope,
      assignedAt: rp.assignedAt,
    }));
  }
}
