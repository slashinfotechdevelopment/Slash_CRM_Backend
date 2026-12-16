import { Injectable, BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { AssignUserDepartmentsDto } from '../dto/assign-user-departments.dto';
import { AuditAction, RecordStatus } from '../../../generated/prisma/enums';
import { UserScopeService } from './user-scope.service';

@Injectable()
export class UserDepartmentAssignmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly userScopeService: UserScopeService,
  ) {}

  /**
   * Atomically replaces department assignments for a user.
   * Enforces that exactly one department must be primary when departments are provided.
   */
  async replaceDepartments(userId: string, dto: AssignUserDepartmentsDto, actorUserId?: string, actorUserType?: string) {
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
        'Only Super Admins are permitted to modify Super Admin departments.',
      );
    }

    await this.userScopeService.requireTargetScope(actorUserId, actorUserType, 'departments.update', userId, false);

    let resolvedDepartments: Array<{
      id: string;
      code: string;
      name: string;
      isPrimary: boolean;
    }> = [];

    if (dto.departments && dto.departments.length > 0) {
      const primaryCount = dto.departments.filter((d) => d.isPrimary).length;
      if (primaryCount !== 1) {
        throw new BadRequestException(
          'Exactly one department must be designated as primary (isPrimary: true).',
        );
      }

      const codes = dto.departments.map((d) => d.code);
      const departments = await this.prisma.department.findMany({
        where: {
          OR: [{ id: { in: codes } }, { code: { in: codes } }],
          status: RecordStatus.ACTIVE,
          deletedAt: null,
        },
      });

      if (departments.length !== dto.departments.length) {
        throw new BadRequestException(
          'One or more specified departments are invalid, inactive, or do not exist.',
        );
      }

      resolvedDepartments = dto.departments.map((item) => {
        const match = departments.find(
          (d) =>
            d.id === item.code ||
            d.code.toLowerCase() === item.code.toLowerCase(),
        )!;
        return {
          id: match.id,
          code: match.code,
          name: match.name,
          isPrimary: !!item.isPrimary,
        };
      });
    }

    const previousAssignments = await this.prisma.userDepartment.findMany({
      where: { userId },
      include: { department: { select: { code: true } } },
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.userDepartment.deleteMany({
        where: { userId },
      });

      for (const item of resolvedDepartments) {
        await tx.userDepartment.create({
          data: {
            userId,
            departmentId: item.id,
            isPrimary: item.isPrimary,
            assignedBy: actorUserId || null,
          },
        });
      }
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.UPDATE,
      module: 'users',
      entityType: 'UserDepartment',
      entityId: userId,
      oldValues: {
        departments: previousAssignments.map((pa) => ({
          code: pa.department.code,
          isPrimary: pa.isPrimary,
        })),
      },
      newValues: {
        departments: resolvedDepartments.map((rd) => ({
          code: rd.code,
          isPrimary: rd.isPrimary,
        })),
      },
    });

    return {
      userId,
      departments: resolvedDepartments,
    };
  }
}
