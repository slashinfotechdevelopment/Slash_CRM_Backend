import type { Prisma } from '../../../generated/prisma/client';
import { Injectable, BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UpdateUserDto } from '../dto/update-user.dto';
import { UpdateEmployeeProfileDto } from '../dto/update-employee-profile.dto';
import { AuditAction, MediaStatus, RecordStatus } from '../../../generated/prisma/enums';
import { UserScopeService } from './user-scope.service';
import { UserReadService } from './user-read.service';

@Injectable()
export class UserUpdateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly userScopeService: UserScopeService,
    private readonly userReadService: UserReadService,
  ) {}

  /**
   * Partially updates permitted user common fields and nested type-specific profiles.
   * Protects immutable fields (id, userCode, email, userTypeId, status, roles, departments).
   */
  async update(id: string, dto: UpdateUserDto, actorUserId?: string, actorUserType?: string) {
    const targetUser = await this.prisma.user.findFirst({
      where: { id, deletedAt: null, authenticationRetiredAt: null },
      include: {
        userType: true,
        employeeProfile: true,
      },
    });

    if (!targetUser) {
      throw new NotFoundException(`User with ID '${id}' not found.`);
    }

    if (
      actorUserType !== 'SUPER_ADMIN' &&
      targetUser.userType?.code === 'SUPER_ADMIN'
    ) {
      throw new ForbiddenException(
        'Only Super Admins are permitted to modify Super Admin accounts.',
      );
    }

    

    if (!actorUserId) throw new ForbiddenException('A verified actor is required.');
    if (actorUserId !== id) {
      await this.userScopeService.requireTargetScope(actorUserId, actorUserType, 'users.update', id);
      // The update response includes the user detail. Check that it can be returned before writing.
      await this.userScopeService.requireTargetScope(actorUserId, actorUserType, 'users.view', id);
    }

    // Phone uniqueness check
    if (dto.phone && dto.phone !== targetUser.phone) {
      const existingPhone = await this.prisma.user.findUnique({
        where: { phone: dto.phone },
      });

      if (existingPhone && existingPhone.id !== id) {
        throw new ConflictException(
          `Phone number '${dto.phone}' is already in use by another user.`,
        );
      }
    }

    // Media validation
    if (dto.profileMediaId) {
      const media = await this.prisma.media.findFirst({
        where: {
          id: dto.profileMediaId,
          status: MediaStatus.ACTIVE,
          deletedAt: null,
        },
      });

      if (!media) {
        throw new BadRequestException(
          'Specified profileMediaId does not exist or is inactive.',
        );
      }
    }

    // Dynamic profile validations
    if (dto.profile) {
      if (targetUser.userType?.code !== 'EMPLOYEE')
        throw new BadRequestException('Employee profile data requires an EMPLOYEE account.');
      

      if (targetUser.userType?.code === 'EMPLOYEE') {
        const instance = plainToInstance(UpdateEmployeeProfileDto, dto.profile);
        const errors = validateSync(instance, {
          whitelist: true,
          forbidNonWhitelisted: true,
        });

        if (errors.length > 0) {
          const firstErr =
            errors[0].constraints && Object.values(errors[0].constraints)[0]
              ? Object.values(errors[0].constraints)[0]
              : 'Invalid employee profile update.';
          throw new BadRequestException(
            `Employee profile update failed: ${firstErr}`,
          );
        }

        if (dto.profile.reportingToId) {
          if (dto.profile.reportingToId === id) {
            throw new BadRequestException(
              'An employee cannot report to themselves.',
            );
          }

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
      }
    }

    // Execute atomic update
    await this.prisma.$transaction(async (tx) => {
      const userUpdate: Prisma.UserUncheckedUpdateInput = {
        updatedBy: actorUserId || null,
      };

      if (dto.name !== undefined) userUpdate.name = dto.name;
      if (dto.phone !== undefined) userUpdate.phone = dto.phone;
      if (dto.profileMediaId !== undefined)
        userUpdate.profileMediaId = dto.profileMediaId;

      await tx.user.update({
        where: { id },
        data: userUpdate,
      });

      // Direct root-level designation update for employees
      if (
        dto.designation !== undefined &&
        targetUser.userType?.code === 'EMPLOYEE'
      ) {
        await tx.employeeProfile.upsert({
          where: { userId: id },
          update: { designation: dto.designation },
          create: { userId: id, designation: dto.designation },
        });
      }

      if (dto.profile) {
        if (targetUser.userType?.code === 'EMPLOYEE') {
          const empData: Omit<Prisma.EmployeeProfileUncheckedCreateInput, 'userId'> = {};
          if (dto.profile.designation !== undefined)
            empData.designation = dto.profile.designation;
          if (dto.profile.dateOfJoining !== undefined)
            empData.dateOfJoining = new Date(dto.profile.dateOfJoining);
          if (dto.profile.employmentType !== undefined)
            empData.employmentType = dto.profile.employmentType;
          if (dto.profile.reportingToId !== undefined)
            empData.reportingToId = dto.profile.reportingToId;
          if (dto.profile.notes !== undefined)
            empData.notes = dto.profile.notes;

          await tx.employeeProfile.upsert({
            where: { userId: id },
            update: empData,
            create: { userId: id, ...empData },
          });
        }
      }
    });

    // Audit log
    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.UPDATE,
      module: 'users',
      entityType: 'User',
      entityId: id,
      oldValues: {
        name: targetUser.name,
        phone: targetUser.phone,
        profileMediaId: targetUser.profileMediaId,
        profile:
          targetUser.employeeProfile || null,
      },
      newValues: {
        name: dto.name ?? targetUser.name,
        phone: dto.phone ?? targetUser.phone,
        profileMediaId: dto.profileMediaId ?? targetUser.profileMediaId,
        profile:
          dto.profile ??
          (targetUser.employeeProfile || null),
      },
    });

    return this.userReadService.findOne(id, actorUserId, actorUserType);
  }
}
