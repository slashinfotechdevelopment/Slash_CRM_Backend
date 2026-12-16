import type { Prisma } from '../../../generated/prisma/client';
import { BadRequestException, Injectable } from '@nestjs/common';
import { TaskActorContext } from '../utils/task-visibility.util';
import { RecordStatus } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { UserScopeService } from '../../users/services/user-scope.service';

@Injectable()
export class TaskRecordAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UserScopeService,
  ) {}

  /**
   * Resolves actor context for visibility queries.
   */
  async buildActorContext(actorUserId: string, actorUserType: string, permissionCode: string, tx: Prisma.TransactionClient = this.prisma): Promise<TaskActorContext> {
    const effectiveDataScope = await this.usersService.resolveActorDataScope(
      actorUserId,
      actorUserType,
      permissionCode,
      tx,
    );

    // Fetch actor's accessible departments
    const userDepts =
      (await tx.userDepartment.findMany({
        where: { userId: actorUserId },
        select: { departmentId: true },
      })) || [];
    const departmentIds = userDepts.map((d) => d.departmentId);

    // Fetch direct subordinates (where reportingToId is actor)
    const subordinates =
      (await tx.employeeProfile.findMany({
        where: { reportingToId: actorUserId },
        select: { userId: true },
      })) || [];
    const subordinateUserIds = subordinates.map((s) => s.userId);

    return {
      userId: actorUserId,
      userType: actorUserType,
      departmentIds,
      subordinateUserIds,
      effectiveDataScope,
    };
  }

  /**
   * Resolves the primary department for a given user.
   */
  async resolveUserDepartment(userId: string): Promise<string> {
    const userDepts = await this.prisma.userDepartment.findMany({
      where: { userId },
      orderBy: { isPrimary: 'desc' },
      select: { departmentId: true },
    });

    if (userDepts.length === 0) {
      throw new BadRequestException(
        `User ${userId} is not assigned to any active department. Cannot determine task department.`,
      );
    }

    return userDepts[0].departmentId;
  }

  /**
   * Helper checking direct or role-based permission for an actor.
   */
  async checkUserPermission(userId: string, permissionCode: string): Promise<boolean> {
    const directPerm = await this.prisma.userPermission.findFirst({
      where: {
        userId,
        permission: { code: permissionCode, status: RecordStatus.ACTIVE },
      },
    });

    if (directPerm) {
      return directPerm.effect === 'ALLOW';
    }

    const userRoles =
      (await this.prisma.userRole.findMany({
        where: {
          userId,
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
      })) || [];

    return userRoles.some((ur) => ur.role.permissions.length > 0);
  }
}
