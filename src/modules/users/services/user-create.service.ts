import { Injectable, Logger, BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { UserCodeService } from '../../../common/services/user-code.service';
import { AuditService } from '../../../common/audit/audit.service';
import { OtpService } from '../../auth/services/otp.service';
import { RoleDelegationService } from '../../roles/services/role-delegation.service';
import { CreateUserDto } from '../dto/create-user.dto';
import { AuditAction, DataScope, OtpPurpose, RecordStatus } from '../../../generated/prisma/enums';
import { UserScopeService } from './user-scope.service';

@Injectable()
export class UserCreateService {
  private readonly logger = new Logger('UsersService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly userCodeService: UserCodeService,
    private readonly auditService: AuditService,
    private readonly otpService: OtpService,
    private readonly rolesService: RoleDelegationService,
    private readonly userScopeService: UserScopeService,
  ) {}

  async create(dto: CreateUserDto, actorUserId?: string, actorUserType?: string) {
    if (dto.userType !== undefined && dto.userType !== 'EMPLOYEE')
      throw new BadRequestException('Only EMPLOYEE accounts can be created.');
    if (!actorUserId || !actorUserType) throw new ForbiddenException('A verified actor is required.');
    const creationScope = await this.userScopeService.resolveActorDataScope(actorUserId, actorUserType, 'users.create');
    if (creationScope !== DataScope.ALL && creationScope !== DataScope.DEPARTMENT)
      throw new ForbiddenException('User creation requires installation or department scope.');
    if (creationScope === DataScope.DEPARTMENT) {
      const authorized = await this.prisma.userDepartment.findMany({ where: { userId: actorUserId },
        select: { department: { select: { id: true, code: true } } } });
      if (!dto.departments?.length || dto.departments.some(id => !authorized.some(({department}) => department.id === id || department.code === id)))
        throw new ForbiddenException('Choose departments within your authorized scope.');
    }

    // Validate the employee type.
    const userTypeRecord = await this.prisma.userType.findFirst({
      where: { code: 'EMPLOYEE', status: RecordStatus.ACTIVE },
    });

    if (!userTypeRecord) {
      throw new BadRequestException(
        `User type 'EMPLOYEE' is not active or recognized.`,
      );
    }

    // 3. Unique email check
    const existingEmail = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (existingEmail) {
      throw new ConflictException(
        `User with email '${dto.email}' already exists.`,
      );
    }

    // 4. Unique phone check (if supplied)
    if (dto.phone) {
      const existingPhone = await this.prisma.user.findUnique({
        where: { phone: dto.phone },
      });

      if (existingPhone) {
        throw new ConflictException(
          `User with phone number '${dto.phone}' already exists.`,
        );
      }
    }

    // 5. Dynamic profile validation
    
      if (!dto.profile) {
        throw new BadRequestException(
          'profile object is required for EMPLOYEE user type.',
        );
      }

      if (dto.profile.reportingToId) {
        const manager = await this.prisma.user.findFirst({
          where: {
            id: dto.profile.reportingToId,
            deletedAt: null,
            status: RecordStatus.ACTIVE,
          },
        });

        if (!manager) {
          throw new BadRequestException(
            'Specified reporting manager (reportingToId) does not exist or is inactive.',
          );
        }
      }
    

    // 6. Role validation & delegation authority
    let resolvedRoles: Array<{ id: string; code: string }> = [];
    if (dto.roles && dto.roles.length > 0) {
      if (dto.roles.includes('SUPER_ADMIN')) {
        throw new ForbiddenException(
          'Assignment of the Super Admin role is strictly restricted.',
        );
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

      // If actor is not Super Admin, check delegation authority over roles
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
          const uniqueMissing = [...new Set(unauthorizedPermissions)];
          throw new ForbiddenException(
            `Cannot assign roles containing permissions you do not possess: [${uniqueMissing.join(', ')}]`,
          );
        }
      }

      resolvedRoles = roles.map((r) => ({ id: r.id, code: r.code }));
    }

    // 7. Department validation
    let resolvedDepartments: Array<{ id: string; code: string }> = [];
    if (dto.departments && dto.departments.length > 0) {
      const departments = await this.prisma.department.findMany({
        where: {
          OR: [
            { id: { in: dto.departments } },
            { code: { in: dto.departments } },
          ],
          status: RecordStatus.ACTIVE,
          deletedAt: null,
        },
      });

      if (departments.length !== dto.departments.length) {
        throw new BadRequestException(
          'One or more specified departments are invalid, inactive, or do not exist.',
        );
      }

      resolvedDepartments = departments.map((d) => ({
        id: d.id,
        code: d.code,
      }));
    }

    // 8. Atomic transaction: generate user code, create user, profile, roles, departments
    const createdUser = await this.prisma.$transaction(async (tx) => {
      const userCode = await this.userCodeService.generateNextCode(
        'EMPLOYEE',
        tx,
      );

      const user = await tx.user.create({
        data: {
          userCode,
          userTypeId: userTypeRecord.id,
          name: dto.name,
          email: dto.email,
          phone: dto.phone || null,
          createdBy: actorUserId || null,
          status: RecordStatus.ACTIVE,
        },
      });

      if (dto.profile) {
        await tx.employeeProfile.create({
          data: {
            userId: user.id,
            designation: dto.profile.designation || null,
            dateOfJoining: dto.profile.dateOfJoining
              ? new Date(dto.profile.dateOfJoining)
              : null,
            employmentType: dto.profile.employmentType || null,
            reportingToId: dto.profile.reportingToId || null,
            notes: dto.profile.notes || null,
          },
        });
      }

      for (const role of resolvedRoles) {
        await tx.userRole.create({
          data: {
            userId: user.id,
            roleId: role.id,
            assignedBy: actorUserId || null,
          },
        });
      }

      for (let i = 0; i < resolvedDepartments.length; i++) {
        await tx.userDepartment.create({
          data: {
            userId: user.id,
            departmentId: resolvedDepartments[i].id,
            isPrimary: i === 0,
            assignedBy: actorUserId || null,
          },
        });
      }

      return user;
    });

    // 9. Dispatch initial email verification OTP
    try {
      await this.otpService.requestOtp({
        email: createdUser.email,
        purpose: OtpPurpose.EMAIL_VERIFICATION,
        userId: createdUser.id,
      });
    } catch (otpErr: any) {
      this.logger.warn(
        `Failed to send email verification OTP to ${createdUser.email}: ${otpErr?.message || otpErr}`,
      );
    }

    // 10. Audit logging
    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.CREATE,
      module: 'users',
      entityType: 'User',
      entityId: createdUser.id,
      newValues: {
        id: createdUser.id,
        userCode: createdUser.userCode,
        userType: 'EMPLOYEE',
        name: createdUser.name,
        email: createdUser.email,
        phone: createdUser.phone,
        roles: resolvedRoles.map((r) => r.code),
        departments: resolvedDepartments.map((d) => d.code),
      },
    });

    // 11. Retrieve fully populated user record for return
    return this.findCreatedUserDetails(createdUser.id);
  }

  /**
   * Helper to retrieve complete populated user details after creation.
   */
  private async findCreatedUserDetails(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        userType: {
          select: { id: true, code: true, name: true },
        },
        employeeProfile: true,
        userRoles: {
          include: {
            role: {
              select: { id: true, code: true, name: true },
            },
          },
        },
        departments: {
          include: {
            department: {
              select: { id: true, code: true, name: true },
            },
          },
        },
      },
    });

    if (!user) {
      return null;
    }

    return {
      id: user.id,
      userCode: user.userCode,
      name: user.name,
      email: user.email,
      phone: user.phone,
      status: user.status,
      emailVerifiedAt: user.emailVerifiedAt,
      userType: user.userType,
      roles: user.userRoles.map((ur) => ur.role),
      departments: user.departments.map((ud) => ({
        ...ud.department,
        isPrimary: ud.isPrimary,
      })),
      profile:
        user.userType?.code === 'EMPLOYEE'
          ? user.employeeProfile
          : null,
      createdAt: user.createdAt,
    };
  }
}
