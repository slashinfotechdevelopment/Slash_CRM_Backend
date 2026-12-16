import { Injectable, BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { RoleDelegationService } from '../../roles/services/role-delegation.service';
import { AssignUserRolesDto } from '../dto/assign-user-roles.dto';
import { AuditAction, RecordStatus } from '../../../generated/prisma/enums';
import { UserScopeService } from './user-scope.service';

@Injectable()
export class UserRoleAssignmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly rolesService: RoleDelegationService,
    private readonly userScopeService: UserScopeService,
  ) {}

  /**
   * Adds one or more roles to a user without removing existing assignments.
   */
  async addRoles(userId: string, dto: AssignUserRolesDto, actorUserId?: string, actorUserType?: string) {
    const targetUser = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null, authenticationRetiredAt: null },
      include: { userType: true },
    });

    if (!targetUser) {
      throw new NotFoundException(`User with ID '${userId}' not found.`);
    }

    if (
      actorUserType !== 'SUPER_ADMIN' &&
      targetUser.userType?.code === 'SUPER_ADMIN'
    ) {
      throw new ForbiddenException(
        'Only Super Admins are permitted to modify Super Admin roles.',
      );
    }

    await this.userScopeService.requireTargetScope(actorUserId, actorUserType, 'roles.assign', userId, false);

    if (actorUserId === targetUser.id && actorUserType !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Users cannot modify their own roles.');
    }

    const roles = await this.prisma.role.findMany({
      where: {
        OR: [{ id: { in: dto.roles } }, { code: { in: dto.roles } }],
        status: RecordStatus.ACTIVE,
        deletedAt: null,
      },
      include: {
        permissions: {
          include: { permission: true },
        },
      },
    });

    if (roles.length !== dto.roles.length) {
      throw new BadRequestException(
        'One or more specified roles are invalid, inactive, or do not exist.',
      );
    }

    if (roles.some((r) => r.code === 'SUPER_ADMIN')) {
      throw new ForbiddenException(
        'Assignment of the Super Admin role is strictly restricted.',
      );
    }

    if (actorUserType !== 'SUPER_ADMIN' && actorUserId) {
      const actorPermissions =
        await this.rolesService.getActorEffectivePermissions(actorUserId);
      const unauthorizedPermissions: string[] = [];

      for (const role of roles) {
        for (const rp of role.permissions) {
          if (
            rp.permission.status === RecordStatus.ACTIVE &&
            !actorPermissions.has(rp.permission.code)
          ) {
            unauthorizedPermissions.push(rp.permission.code);
          }
        }
      }

      if (unauthorizedPermissions.length > 0) {
        throw new ForbiddenException(
          `Cannot assign roles containing permissions you do not possess: [${[...new Set(unauthorizedPermissions)].join(', ')}]`,
        );
      }
    }

    const existingAssignments = await this.prisma.userRole.findMany({
      where: { userId },
      select: { roleId: true },
    });
    const existingRoleIds = new Set(existingAssignments.map((a) => a.roleId));

    await this.prisma.$transaction(async (tx) => {
      for (const role of roles) {
        if (!existingRoleIds.has(role.id)) {
          await tx.userRole.create({
            data: {
              userId,
              roleId: role.id,
              assignedBy: actorUserId || null,
            },
          });
        }
      }
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.ROLE_ASSIGNMENT,
      module: 'users',
      entityType: 'UserRole',
      entityId: userId,
      newValues: { addedRoles: roles.map((r) => r.code) },
    });

    const updatedUserRoles = await this.prisma.userRole.findMany({
      where: { userId },
      include: { role: { select: { id: true, code: true, name: true } } },
    });

    return {
      userId,
      roles: updatedUserRoles.map((ur) => ur.role),
    };
  }

  /**
   * Removes a specific role assignment from a user.
   */
  async removeRole(userId: string, roleIdentifier: string, actorUserId?: string, actorUserType?: string) {
    const targetUser = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null, authenticationRetiredAt: null },
      include: { userType: true },
    });

    if (!targetUser) {
      throw new NotFoundException(`User with ID '${userId}' not found.`);
    }

    if (
      actorUserType !== 'SUPER_ADMIN' &&
      targetUser.userType?.code === 'SUPER_ADMIN'
    ) {
      throw new ForbiddenException(
        'Only Super Admins are permitted to modify Super Admin roles.',
      );
    }

    await this.userScopeService.requireTargetScope(actorUserId, actorUserType, 'roles.assign', userId, false);

    if (actorUserId === targetUser.id && actorUserType !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Users cannot modify their own roles.');
    }

    const role = await this.prisma.role.findFirst({
      where: {
        OR: [{ id: roleIdentifier }, { code: roleIdentifier }],
        deletedAt: null,
      },
    });

    if (!role) {
      throw new NotFoundException(`Role '${roleIdentifier}' not found.`);
    }

    const assignment = await this.prisma.userRole.findUnique({
      where: {
        userId_roleId: {
          userId,
          roleId: role.id,
        },
      },
    });

    if (!assignment) {
      throw new NotFoundException(
        `Role '${role.name}' is not currently assigned to this user.`,
      );
    }

    await this.prisma.userRole.delete({
      where: {
        userId_roleId: {
          userId,
          roleId: role.id,
        },
      },
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.ROLE_ASSIGNMENT,
      module: 'users',
      entityType: 'UserRole',
      entityId: userId,
      oldValues: { removedRole: role.code },
    });

    return {
      message: `Role '${role.name}' removed from user successfully.`,
    };
  }

  /**
   * Replaces all role assignments for a user.
   * Atomically validates existence, delegation authority, and Super Admin restrictions.
   */
  async replaceRoles(userId: string, dto: AssignUserRolesDto, actorUserId?: string, actorUserType?: string) {
    const targetUser = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null, authenticationRetiredAt: null },
      include: { userType: true },
    });

    if (!targetUser) {
      throw new NotFoundException(`User with ID '${userId}' not found.`);
    }

    if (
      actorUserType !== 'SUPER_ADMIN' &&
      targetUser.userType?.code === 'SUPER_ADMIN'
    ) {
      throw new ForbiddenException(
        'Only Super Admins are permitted to modify Super Admin roles.',
      );
    }

    await this.userScopeService.requireTargetScope(actorUserId, actorUserType, 'roles.assign', userId, false);

    if (actorUserId === targetUser.id && actorUserType !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Users cannot modify their own roles.');
    }

    // Resolve roles
    const roles = await this.prisma.role.findMany({
      where: {
        OR: [{ id: { in: dto.roles } }, { code: { in: dto.roles } }],
        status: RecordStatus.ACTIVE,
        deletedAt: null,
      },
      include: {
        permissions: {
          include: { permission: true },
        },
      },
    });

    if (roles.length !== dto.roles.length) {
      throw new BadRequestException(
        'One or more specified roles are invalid, inactive, or do not exist.',
      );
    }

    if (roles.some((r) => r.code === 'SUPER_ADMIN')) {
      throw new ForbiddenException(
        'Assignment of the Super Admin role is strictly restricted.',
      );
    }

    // Delegation authority check
    if (actorUserType !== 'SUPER_ADMIN' && actorUserId) {
      const actorPermissions =
        await this.rolesService.getActorEffectivePermissions(actorUserId);
      const unauthorizedPermissions: string[] = [];

      for (const role of roles) {
        for (const rp of role.permissions) {
          if (
            rp.permission.status === RecordStatus.ACTIVE &&
            !actorPermissions.has(rp.permission.code)
          ) {
            unauthorizedPermissions.push(rp.permission.code);
          }
        }
      }

      if (unauthorizedPermissions.length > 0) {
        throw new ForbiddenException(
          `Cannot assign roles containing permissions you do not possess: [${[...new Set(unauthorizedPermissions)].join(', ')}]`,
        );
      }
    }

    const previousRoles = await this.prisma.userRole.findMany({
      where: { userId },
      include: { role: { select: { code: true } } },
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({
        where: { userId },
      });

      for (const role of roles) {
        await tx.userRole.create({
          data: {
            userId,
            roleId: role.id,
            assignedBy: actorUserId || null,
          },
        });
      }
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.ROLE_ASSIGNMENT,
      module: 'users',
      entityType: 'UserRole',
      entityId: userId,
      oldValues: { roles: previousRoles.map((pr) => pr.role.code) },
      newValues: { roles: roles.map((r) => r.code) },
    });

    return {
      userId,
      roles: roles.map((r) => ({ id: r.id, code: r.code, name: r.name })),
    };
  }
}
