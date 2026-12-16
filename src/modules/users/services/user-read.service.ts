import type { Prisma } from '../../../generated/prisma/client';
import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { RoleDelegationService } from '../../roles/services/role-delegation.service';
import { UserQueryDto } from '../dto/user-query.dto';
import { UserScopeService } from './user-scope.service';

@Injectable()
export class UserReadService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rolesService: RoleDelegationService,
    private readonly userScopeService: UserScopeService,
  ) {}

  /**
   * Retrieves a paginated list of users with search, multi-field filters, sorting,
   * and authorization data scope applied directly at the database query level.
   */
  async findAll(query: UserQueryDto, actorUserId?: string, actorUserType?: string) {
    if (query.createdFrom && query.createdTo) {
      if (new Date(query.createdFrom) > new Date(query.createdTo)) {
        throw new BadRequestException(
          'createdFrom date cannot be later than createdTo date.',
        );
      }
    }

    const scopeWhere = await this.userScopeService.buildDataScopeWhere(
      actorUserId,
      actorUserType,
      'users.view',
      { onlyDeleted: query.onlyDeleted },
    );

    const andConditions: Prisma.UserWhereInput[] = [scopeWhere];

    if (query.search) {
      andConditions.push({
        OR: [
          { name: { contains: query.search } },
          { email: { contains: query.search } },
          { userCode: { contains: query.search } },
        ],
      });
    }

    if (query.userType) {
      andConditions.push({
        userType: { code: query.userType },
      });
    }

    if (query.role) {
      andConditions.push({
        userRoles: {
          some: {
            OR: [{ roleId: query.role }, { role: { code: query.role } }],
          },
        },
      });
    }

    if (query.department) {
      andConditions.push({
        departments: {
          some: {
            OR: [
              { departmentId: query.department },
              { department: { code: query.department } },
            ],
          },
        },
      });
    }

    if (query.status) {
      andConditions.push({ status: query.status });
    }

    if (query.emailVerified !== undefined) {
      if (query.emailVerified) {
        andConditions.push({ emailVerifiedAt: { not: null } });
      } else {
        andConditions.push({ emailVerifiedAt: null });
      }
    }

    if (query.createdFrom || query.createdTo) {
      const createdAtFilter: Prisma.DateTimeFilter = {};
      if (query.createdFrom) {
        createdAtFilter.gte = new Date(query.createdFrom);
      }
      if (query.createdTo) {
        createdAtFilter.lte = new Date(query.createdTo);
      }
      andConditions.push({ createdAt: createdAtFilter });
    }

    const where = { AND: andConditions };

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;
    const sortBy = query.sortBy || 'createdAt';
    const sortOrder = (query.sortOrder || 'DESC').toLowerCase() as
      | 'asc'
      | 'desc';

    const [total, users] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: {
          [sortBy]: sortOrder,
        },
        include: {
          userType: { select: { code: true, name: true } },
          employeeProfile: { select: { designation: true } },
          profileMedia: {
            select: {
              id: true,
              fileUrl: true,
              originalName: true,
              mimeType: true,
            },
          },
          userRoles: {
            include: {
              role: { select: { id: true, code: true, name: true } },
            },
          },
          departments: {
            include: {
              department: { select: { id: true, code: true, name: true } },
            },
          },
        },
      }),
    ]);

    const items = users.map((u) => ({
      id: u.id,
      userCode: u.userCode,
      name: u.name,
      email: u.email,
      phone: u.phone,
      designation: u.employeeProfile?.designation || null,
      userType: u.userType,
      status: u.status,
      emailVerified: u.emailVerifiedAt !== null,
      deletedAt: u.deletedAt,
      profileMedia: u.profileMedia || null,
      roles: u.userRoles.map((ur) => ur.role),
      departments: u.departments.map((ud) => ({
        id: ud.department.id,
        code: ud.department.code,
        name: ud.department.name,
        isPrimary: ud.isPrimary,
      })),
      createdAt: u.createdAt,
    }));

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 0,
      },
    };
  }

  /**
   * Retrieves complete user details with type-specific profiles, role permissions,
   * and department assignments, enforcing data scope and security rules.
   */
  async findOne(id: string, actorUserId?: string, actorUserType?: string) {
    const scopeWhere = actorUserId === id ? { id, deletedAt: null, authenticationRetiredAt: null } : await this.userScopeService.buildDataScopeWhere(
      actorUserId,
      actorUserType,
      'users.view',
    );

    const user = await this.prisma.user.findFirst({
      where: {
        id,
        AND: [scopeWhere],
      },
      include: {
        userType: {
          select: { id: true, code: true, name: true, description: true },
        },
        profileMedia: {
          select: {
            id: true,
            fileUrl: true,
            originalName: true,
            mimeType: true,
          },
        },
        employeeProfile: true,
        userRoles: {
          include: {
            role: {
              select: {
                id: true,
                code: true,
                name: true,
                description: true,
                isSystem: true,
              },
            },
          },
        },
        departments: {
          include: {
            department: {
              select: {
                id: true,
                code: true,
                name: true,
                description: true,
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException(`User with ID '${id}' not found.`);
    }

    if (actorUserType !== 'SUPER_ADMIN' && user.userType?.code === 'SUPER_ADMIN') {
      throw new NotFoundException(`User with ID '${id}' not found.`);
    }

    let reportingTo: any = null;
    if (user.employeeProfile?.reportingToId) {
      reportingTo = await this.prisma.user.findUnique({
        where: { id: user.employeeProfile.reportingToId },
        select: {
          id: true,
          userCode: true,
          name: true,
          email: true,
        },
      });
    }

    let effectivePermissions: string[] = [];
    if (
      actorUserType === 'SUPER_ADMIN' ||
      (actorUserId && (await this.rolesService.getActorEffectivePermissions(actorUserId)).has('permissions.view')) ||
      actorUserId === user.id
    ) {
      const perms = await this.rolesService.getActorEffectivePermissions(
        user.id,
      );
      effectivePermissions = Array.from(perms);
    }

    return {
      id: user.id,
      userCode: user.userCode,
      name: user.name,
      email: user.email,
      phone: user.phone,
      status: user.status,
      emailVerified: user.emailVerifiedAt !== null,
      emailVerifiedAt: user.emailVerifiedAt,
      profileMedia: user.profileMedia || null,
      userType: user.userType,
      roles: (user.userRoles || []).map((ur) => ur.role),
      departments: (user.departments || []).map((ud) => ({
        ...ud.department,
        isPrimary: ud.isPrimary,
      })),
      profile:
        user.userType?.code === 'EMPLOYEE'
          ? user.employeeProfile
            ? { ...user.employeeProfile, reportingTo }
            : null
          : null,
      effectivePermissions,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}
