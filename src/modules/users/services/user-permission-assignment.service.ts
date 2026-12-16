import { Injectable, BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { RoleDelegationService } from '../../roles/services/role-delegation.service';
import { AssignUserPermissionsDto } from '../dto/assign-user-permissions.dto';
import { AuditAction, DataScope, PermissionEffect, RecordStatus } from '../../../generated/prisma/enums';
import { UserScopeService } from './user-scope.service';

@Injectable()
export class UserPermissionAssignmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly rolesService: RoleDelegationService,
    private readonly userScopeService: UserScopeService,
  ) {}

  /**
   * Atomically replaces individual permission overrides (ALLOW / DENY) for a user.
   * Enforces delegation authority for ALLOW grants.
   */
  async replacePermissions(userId: string, dto: AssignUserPermissionsDto, actorUserId?: string, actorUserType?: string) {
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
        'Only Super Admins are permitted to modify Super Admin permissions.',
      );
    }

    if (actorUserId === userId && actorUserType !== 'SUPER_ADMIN') {
      throw new ForbiddenException(
        'Users cannot modify their own permissions.',
      );
    }

    await this.userScopeService.requireTargetScope(actorUserId, actorUserType, 'permissions.assign', userId, false);

    let resolvedOverrides: Array<{
      permissionId: string;
      code: string;
      effect: PermissionEffect;
      dataScope: DataScope | null;
      reason: string | null;
    }> = [];

    if (dto.permissions && dto.permissions.length > 0) {
      const codes = dto.permissions.map((p) => (p.code || p.permissionId || '').trim());
      const permissions = await this.prisma.permission.findMany({
        where: {
          OR: [{ id: { in: codes } }, { code: { in: codes } }],
          status: RecordStatus.ACTIVE,
        },
      });

      if (permissions.length !== dto.permissions.length) {
        throw new BadRequestException(
          'One or more specified permissions are invalid, inactive, or do not exist.',
        );
      }

      // Delegation check for ALLOW
      if (actorUserType !== 'SUPER_ADMIN' && actorUserId) {
        const actorPermissions =
          await this.rolesService.getActorEffectivePermissions(actorUserId);
        const unauthorized: string[] = [];

        for (const item of dto.permissions) {
          if (item.effect === PermissionEffect.ALLOW) {
            const itemKey = (item.code || item.permissionId || '').trim();
            const perm = permissions.find(
              (p) =>
                p.id === itemKey ||
                p.code.toLowerCase() === itemKey.toLowerCase(),
            )!;
            if (!actorPermissions.has(perm.code)) {
              unauthorized.push(perm.code);
            }
          }
        }

        if (unauthorized.length > 0) {
          throw new ForbiddenException(
            `Cannot grant permissions you do not possess: [${[...new Set(unauthorized)].join(', ')}]`,
          );
        }
      }

      resolvedOverrides = dto.permissions.map((item) => {
        const itemKey = (item.code || item.permissionId || '').trim();
        const perm = permissions.find(
          (p) =>
            p.id === itemKey ||
            p.code.toLowerCase() === itemKey.toLowerCase(),
        )!;
        return {
          permissionId: perm.id,
          code: perm.code,
          effect: item.effect,
          dataScope:
            item.effect === PermissionEffect.ALLOW
              ? item.dataScope || DataScope.ALL
              : null,
          reason: item.reason || null,
        };
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.userPermission.deleteMany({
        where: { userId },
      });

      for (const item of resolvedOverrides) {
        await tx.userPermission.create({
          data: {
            userId,
            permissionId: item.permissionId,
            effect: item.effect,
            dataScope: item.dataScope,
            reason: item.reason,
            assignedBy: actorUserId || null,
          },
        });
      }
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.PERMISSION_CHANGE,
      module: 'users',
      entityType: 'UserPermission',
      entityId: userId,
      newValues: {
        overrides: resolvedOverrides.map((ro) => ({
          code: ro.code,
          effect: ro.effect,
          dataScope: ro.dataScope,
          reason: ro.reason,
        })),
      },
    });

    return {
      userId,
      permissions: resolvedOverrides,
    };
  }
}
