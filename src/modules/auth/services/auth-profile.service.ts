import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { activeLoginIdentity, canAuthenticate } from '../utils/auth-eligibility.util';
import { PermissionEffect, RecordStatus } from '../../../generated/prisma/enums';

@Injectable()
export class AuthProfileService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Resolves effective permissions for a user:
   * 1. If SUPER_ADMIN user type, returns all active permissions.
   * 2. Otherwise aggregates permissions from user's roles.
   * 3. Applies explicit UserPermission overrides (DENY overrides ALLOW).
   */
  async resolveUserPermissions(userId: string, userTypeCode: string): Promise<string[]> {
    if (userTypeCode === 'SUPER_ADMIN') {
      const allActivePerms = await this.prisma.permission.findMany({
        where: { status: RecordStatus.ACTIVE },
        select: { code: true },
      });
      return allActivePerms.map((p) => p.code);
    }

    // 1. Role-based permissions
    const userRoles = await this.prisma.userRole.findMany({
      where: { userId },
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

    // 2. User-specific permission overrides (DENY overrides ALLOW)
    const userPermissions = await this.prisma.userPermission.findMany({
      where: { userId },
      include: { permission: true },
    });

    for (const up of userPermissions) {
      if (up.permission.status === RecordStatus.ACTIVE) {
        if (up.effect === PermissionEffect.DENY) {
          permissionSet.delete(up.permission.code);
        } else if (up.effect === PermissionEffect.ALLOW) {
          permissionSet.add(up.permission.code);
        }
      }
    }

    return Array.from(permissionSet);
  }

  /**
   * Fetches profile and effective permissions of current authenticated user.
   */
  async getMe(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, ...activeLoginIdentity },
      include: {
        userType: true,
        userRoles: {
          include: { role: true },
        },
        departments: {
          include: { department: true },
        },
        employeeProfile: true,
      },
    });

    if (!canAuthenticate(user)) {
      throw new UnauthorizedException('User account is inactive or not found.');
    }

    const permissions = await this.resolveUserPermissions(
      user.id,
      user.userType.code,
    );

    return {
      id: user.id,
      userCode: user.userCode,
      name: user.name,
      email: user.email,
      phone: user.phone,
      emailVerifiedAt: user.emailVerifiedAt,
      status: user.status,
      userType: {
        id: user.userType.id,
        code: user.userType.code,
        name: user.userType.name,
      },
      roles: user.userRoles.map((ur) => ({
        id: ur.role.id,
        code: ur.role.code,
        name: ur.role.name,
      })),
      departments: user.departments.map((ud) => ({
        id: ud.department.id,
        code: ud.department.code,
        name: ud.department.name,
        isPrimary: ud.isPrimary,
      })),
      permissions,
      employeeProfile: user.employeeProfile || null,
      createdAt: user.createdAt,
    };
  }
}
