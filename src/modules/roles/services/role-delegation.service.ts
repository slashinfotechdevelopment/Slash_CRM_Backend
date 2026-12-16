import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { PermissionEffect, RecordStatus } from '../../../generated/prisma/enums';

@Injectable()
export class RoleDelegationService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Helper to resolve effective permissions for a user (roles + direct overrides).
   */
  async getActorEffectivePermissions(actorUserId: string): Promise<Set<string>> {
    const userRoles = await this.prisma.userRole.findMany({
      where: { userId: actorUserId },
      include: {
        role: {
          include: {
            permissions: {
              include: { permission: true },
            },
          },
        },
      },
    });

    const permissionSet = new Set<string>();
    for (const ur of userRoles) {
      if (ur.role.status === RecordStatus.ACTIVE && !ur.role.deletedAt) {
        for (const rp of ur.role.permissions) {
          if (rp.permission.status === RecordStatus.ACTIVE) {
            permissionSet.add(rp.permission.code);
          }
        }
      }
    }

    const directPermissions = await this.prisma.userPermission.findMany({
      where: { userId: actorUserId },
      include: { permission: true },
    });

    for (const dp of directPermissions) {
      if (dp.permission.status === RecordStatus.ACTIVE) {
        if (dp.effect === PermissionEffect.DENY) {
          permissionSet.delete(dp.permission.code);
        } else if (dp.effect === PermissionEffect.ALLOW) {
          permissionSet.add(dp.permission.code);
        }
      }
    }

    return permissionSet;
  }

  /**
   * Enforces permission delegation authority: Non-Super Admin users can only
   * assign permissions they themselves possess.
   */
  async validateDelegationAuthority(
    permissionIds: string[],
    actorUserId?: string,
    actorUserType?: string,
  ): Promise<void> {
    if (actorUserType === 'SUPER_ADMIN' || !actorUserId) {
      return;
    }

    const actorPermissions = await this.getActorEffectivePermissions(actorUserId);

    const permissionsToAssign = await this.prisma.permission.findMany({
      where: { id: { in: permissionIds } },
      select: { id: true, code: true },
    });

    const unauthorizedCodes: string[] = [];
    for (const p of permissionsToAssign) {
      if (!actorPermissions.has(p.code)) {
        unauthorizedCodes.push(p.code);
      }
    }

    if (unauthorizedCodes.length > 0) {
      throw new ForbiddenException(
        `Cannot delegate permissions you do not possess: [${unauthorizedCodes.join(', ')}]`,
      );
    }
  }
}
