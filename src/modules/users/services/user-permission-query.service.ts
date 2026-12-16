import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { DataScope, PermissionEffect, RecordStatus } from '../../../generated/prisma/enums';
import { UserScopeService } from './user-scope.service';

@Injectable()
export class UserPermissionQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly userScopeService: UserScopeService,
  ) {}

  /**
   * Retrieves effective permissions for a user, resolving role grants and direct
   * ALLOW / DENY overrides using the documented 5-tier precedence model.
   */
  async getEffectivePermissions(userId: string, actorUserId?: string, actorUserType?: string) {
    const scopeWhere = await this.userScopeService.buildDataScopeWhere(
      actorUserId,
      actorUserType,
      'users.view',
    );

    const targetUser = await this.prisma.user.findFirst({
      where: {
        id: userId,
        AND: [scopeWhere],
      },
      include: {
        userType: true,
        userRoles: {
          include: {
            role: {
              include: {
                permissions: {
                  include: { permission: true },
                },
              },
            },
          },
        },
        userPermissions: {
          include: { permission: true },
        },
      },
    });

    if (!targetUser) {
      throw new NotFoundException(`User with ID '${userId}' not found.`);
    }

    if (
      actorUserType !== 'SUPER_ADMIN' && targetUser.userType?.code === 'SUPER_ADMIN'
    ) {
      throw new NotFoundException(`User with ID '${userId}' not found.`);
    }

    // 1. System level restrictions: Inactive or deleted users receive 0 permissions
    if (
      targetUser.status !== RecordStatus.ACTIVE ||
      targetUser.deletedAt !== null
    ) {
      return {
        userId: targetUser.id,
        userCode: targetUser.userCode,
        roles: [],
        permissions: [],
      };
    }

    // If Super Admin account: granted ALL active permissions at system level
    if (targetUser.userType?.code === 'SUPER_ADMIN') {
      const allActivePerms = await this.prisma.permission.findMany({
        where: { status: RecordStatus.ACTIVE },
      });
      return {
        userId: targetUser.id,
        userCode: targetUser.userCode,
        roles: ['SUPER_ADMIN'],
        permissions: allActivePerms.map((p) => ({
          code: p.code,
          name: p.name,
          module: p.module,
          action: p.action,
          effect: PermissionEffect.ALLOW,
          dataScope: DataScope.ALL,
          source: 'SYSTEM',
        })),
      };
    }

    const rank: Record<DataScope, number> = {
      OWN: 0,
      ASSIGNED: 1,
      DEPARTMENT: 2,
      ALL: 3,
    };

    const effectiveMap = new Map<
      string,
      {
        code: string;
        name: string;
        module: string;
        action: string;
        effect: PermissionEffect;
        dataScope: DataScope | null;
        source: 'ROLE' | 'USER_OVERRIDE';
        reason?: string | null;
      }
    >();

    // 2. Direct user overrides take highest precedence (DENY overrides role ALLOW)
    for (const dp of targetUser.userPermissions) {
      if (dp.permission.status === RecordStatus.ACTIVE) {
        effectiveMap.set(dp.permission.code, {
          code: dp.permission.code,
          name: dp.permission.name,
          module: dp.permission.module,
          action: dp.permission.action,
          effect: dp.effect,
          dataScope:
            dp.effect === PermissionEffect.ALLOW
              ? dp.dataScope || DataScope.ALL
              : null,
          source: 'USER_OVERRIDE',
          reason: dp.reason,
        });
      }
    }

    // 3. Role-based permissions (only if not overridden directly by user)
    const activeRoles = targetUser.userRoles.filter(
      (ur) => ur.role.status === RecordStatus.ACTIVE && !ur.role.deletedAt,
    );

    for (const ur of activeRoles) {
      for (const rp of ur.role.permissions) {
        if (rp.permission.status === RecordStatus.ACTIVE) {
          const permCode = rp.permission.code;

          // If already defined by direct user override, user override wins!
          if (
            effectiveMap.has(permCode) &&
            effectiveMap.get(permCode)!.source === 'USER_OVERRIDE'
          ) {
            continue;
          }

          if (!effectiveMap.has(permCode)) {
            effectiveMap.set(permCode, {
              code: rp.permission.code,
              name: rp.permission.name,
              module: rp.permission.module,
              action: rp.permission.action,
              effect: PermissionEffect.ALLOW,
              dataScope: rp.dataScope,
              source: 'ROLE',
            });
          } else {
            const existing = effectiveMap.get(permCode)!;
            if (
              existing.dataScope &&
              rank[rp.dataScope] > rank[existing.dataScope]
            ) {
              existing.dataScope = rp.dataScope;
            }
          }
        }
      }
    }

    return {
      userId: targetUser.id,
      userCode: targetUser.userCode,
      roles: activeRoles.map((ur) => ur.role.code),
      permissions: Array.from(effectiveMap.values()),
    };
  }
}
