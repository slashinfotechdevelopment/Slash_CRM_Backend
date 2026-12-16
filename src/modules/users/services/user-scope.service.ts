import { Injectable, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import type { Prisma } from '../../../generated/prisma/client';
import { DataScope, PermissionEffect, RecordStatus } from '../../../generated/prisma/enums';

@Injectable()
export class UserScopeService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Resolves the effective DataScope for an actor for a specific permission code.
   * Super Admin => ALL
   * Other => Check user_permissions (direct ALLOW override) then user_roles.
   */
  async resolveActorDataScope(actorUserId: string, actorUserType: string, permissionCode: string = 'users.view', tx: Prisma.TransactionClient = this.prisma): Promise<DataScope> {
    if (actorUserType === 'SUPER_ADMIN') {
      return DataScope.ALL;
    }
    

    if (actorUserType !== 'EMPLOYEE') {
      throw new ForbiddenException('An active internal account is required.');
    }

    // 1. Direct permission override
    const directPerm = await tx.userPermission.findFirst({
      where: {
        userId: actorUserId,
        permission: { code: permissionCode, status: RecordStatus.ACTIVE },
      },
    });

    if (directPerm?.effect === PermissionEffect.DENY) throw new ForbiddenException('The relevant permission is denied.');
    if (
      directPerm &&
      directPerm.effect === PermissionEffect.ALLOW &&
      directPerm.dataScope
    ) {
      return directPerm.dataScope;
    }

    // 2. Role permissions
    const userRoles = await tx.userRole.findMany({
      where: {
        userId: actorUserId,
        role: { status: RecordStatus.ACTIVE, deletedAt: null },
      },
      include: {
        role: {
          include: {
            permissions: {
              where: {
                permission: { code: permissionCode, status: RecordStatus.ACTIVE },
              },
            },
          },
        },
      },
    });

    const rank: Record<DataScope, number> = {
      OWN: 0,
      ASSIGNED: 1,
      DEPARTMENT: 2,
      ALL: 3,
    };

    let highestScope: DataScope | null = null;
    for (const ur of userRoles) {
      for (const rp of ur.role.permissions) {
        if (!highestScope || rank[rp.dataScope] > rank[highestScope]) {
          highestScope = rp.dataScope;
        }
      }
    }

    if (highestScope) {
      return highestScope;
    }

    throw new ForbiddenException('The relevant permission is required.');
  }

  /**
   * Builds an authorization-aware Prisma WHERE filter based on the actor's userType
   * and resolved data scope.
   */
  async buildDataScopeWhere(actorUserId?: string, actorUserType?: string, permissionCode: string = 'users.view', options?: { onlyDeleted?: boolean }, tx: Prisma.TransactionClient = this.prisma): Promise<Prisma.UserWhereInput> {
    let deletedFilter: Prisma.UserWhereInput = { deletedAt: null, authenticationRetiredAt: null };
    if (options?.onlyDeleted) {
      deletedFilter = { deletedAt: { not: null }, authenticationRetiredAt: null };
    }

    // 1. Super Admin: full visibility
    if (actorUserType === 'SUPER_ADMIN') {
      return { ...deletedFilter };
    }

    if (!actorUserId) {
      return { id: '__UNAUTHORIZED__', deletedAt: null };
    }

    const scope = await this.resolveActorDataScope(
      actorUserId,
      actorUserType || '',
      permissionCode,
    );

    // Common restriction: Non-Super-Admins can NEVER see SUPER_ADMIN accounts
    const baseCondition: Prisma.UserWhereInput = {
      ...deletedFilter,
      userType: { code: 'EMPLOYEE' },
    };

    if (scope === DataScope.ALL) {
      
      return baseCondition;
    }

    if (scope === DataScope.DEPARTMENT) {
      const userDepts = await tx.userDepartment.findMany({
        where: { userId: actorUserId },
        select: { departmentId: true },
      });
      const deptIds = userDepts.map((d) => d.departmentId);

      const deptCondition: Prisma.UserWhereInput = {
        ...baseCondition,
        departments: {
          some: {
            departmentId: { in: deptIds },
          },
        },
      };
      
      return deptCondition;
    }

    if (scope === DataScope.ASSIGNED) {
      return {
        ...baseCondition,
        OR: [
          { id: actorUserId },
          { employeeProfile: { reportingToId: actorUserId } },
        ],
      };
    }

    // Scope === OWN: only own account
    return {
      id: actorUserId,
      deletedAt: null,
    };
  }

  /**
   * Checks a target account against the permission scope for the requested operation.
   */
  async requireTargetScope(actorId: string | undefined, actorType: string | undefined, permission: string, targetId: string, onlyDeleted = false) {
    const scope = await this.buildDataScopeWhere(actorId, actorType, permission, { onlyDeleted });
    if (!await this.prisma.user.findFirst({ where: { AND: [scope, { id: targetId }] }, select: { id: true } }))
      throw new ForbiddenException('The account is outside the authorized scope.');
  }
}
