import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { AuditAction } from '../../../generated/prisma/enums';
import { AttendanceAccessService } from './attendance-access.service';
import { AssignShiftDto, UpdateShiftAssignmentDto } from '../dto/assign-shift.dto';
import { formatDateOnly, parseDateOnly } from '../utils/attendance-calendar.util';
import { intervalsOverlap } from '../utils/attendance-interval.util';
import { formatShiftAssignment } from '../utils/attendance-shift-projection.util';

@Injectable()
export class AttendanceShiftAssignmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly accessService: AttendanceAccessService,
  ) {}

  /**
   * Assigns a shift to an employee with:
   * 1. Data scope verification via AttendanceAccessService
   * 2. Transactional Level-1 (EmployeeProfile) and Level-2 (EmployeeShiftAssignment) pessimistic locking
   * 3. Zero mathematical interval overlap validation (A_start <= B_end AND A_end >= B_start)
   * 4. Audit logging
   */
  async assignShiftToEmployee(
    dto: AssignShiftDto,
    actorUserId: string,
    actorUserType: string,
  ) {
    // 1. Data scope authorization check
    await this.accessService.assertSupervisorAccess(
      dto.userId,
      actorUserId,
      actorUserType,
      'attendance.manage_shifts',
    );

    // 2. Validate calendar date format and ordering
    const startDate = parseDateOnly(dto.startDate);
    const endDate = dto.endDate ? parseDateOnly(dto.endDate) : null;

    if (endDate && startDate.getTime() > endDate.getTime()) {
      throw new BadRequestException('startDate cannot be after endDate.');
    }

    // 3. Execute under transaction with strict Level-1 -> Level-2 lock hierarchy
    const createdAssignment = await this.prisma.$transaction(async (tx) => {
      // Level 1 Lock: EmployeeProfile
      const profiles = await tx.$queryRaw<Array<{ id: string; user_id: string }>>`
        SELECT id, user_id FROM employee_profiles WHERE user_id = ${dto.userId} FOR UPDATE
      `;

      if (!profiles || profiles.length === 0) {
        throw new NotFoundException(
          `Employee profile not found for user ID "${dto.userId}".`,
        );
      }
      const profile = profiles[0];

      // Verify ShiftDefinition exists
      const shiftDef = await tx.shiftDefinition.findUnique({
        where: { id: dto.shiftDefinitionId },
      });
      if (!shiftDef) {
        throw new NotFoundException(
          `Shift definition with ID "${dto.shiftDefinitionId}" not found.`,
        );
      }

      // Level 2 Lock: Existing EmployeeShiftAssignments for this user
      const existingAssignments = await tx.$queryRaw<
        Array<{
          id: string;
          start_date: Date;
          end_date: Date | null;
          shift_definition_id: string;
        }>
      >`
        SELECT id, start_date, end_date, shift_definition_id
        FROM employee_shift_assignments
        WHERE user_id = ${dto.userId}
        ORDER BY start_date ASC
        FOR UPDATE
      `;

      // Mathematical interval overlap verification
      for (const existing of existingAssignments) {
        const existingStart = parseDateOnly(existing.start_date);
        const existingEnd = existing.end_date ? parseDateOnly(existing.end_date) : null;

        if (intervalsOverlap(startDate, endDate, existingStart, existingEnd)) {
          throw new ConflictException(
            `Shift assignment interval [${formatDateOnly(startDate)} to ${endDate ? formatDateOnly(endDate) : 'indefinite'}] overlaps with existing assignment ${existing.id} [${formatDateOnly(existingStart)} to ${existingEnd ? formatDateOnly(existingEnd) : 'indefinite'}].`,
          );
        }
      }

      // Create new assignment
      return tx.employeeShiftAssignment.create({
        data: {
          employeeProfileId: profile.id,
          userId: dto.userId,
          shiftDefinitionId: dto.shiftDefinitionId,
          startDate,
          endDate,
        },
        include: {
          shiftDefinition: true,
        },
      });
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.CREATE,
      module: 'ATTENDANCE',
      entityType: 'EmployeeShiftAssignment',
      entityId: createdAssignment.id,
      newValues: {
        userId: dto.userId,
        shiftDefinitionId: dto.shiftDefinitionId,
        startDate: formatDateOnly(startDate),
        endDate: endDate ? formatDateOnly(endDate) : null,
      },
    });

    return formatShiftAssignment(createdAssignment);
  }

  /**
   * Updates an existing shift assignment with interval overlap validation against other assignments.
   */
  async updateShiftAssignment(
    assignmentId: string,
    dto: UpdateShiftAssignmentDto,
    actorUserId: string,
    actorUserType: string,
  ) {
    const existing = await this.prisma.employeeShiftAssignment.findUnique({
      where: { id: assignmentId },
    });

    if (!existing) {
      throw new NotFoundException(`Shift assignment with ID "${assignmentId}" not found.`);
    }

    await this.accessService.assertSupervisorAccess(
      existing.userId,
      actorUserId,
      actorUserType,
      'attendance.manage_shifts',
    );

    const startDate = dto.startDate ? parseDateOnly(dto.startDate) : parseDateOnly(existing.startDate);
    const endDate =
      dto.endDate !== undefined
        ? dto.endDate
          ? parseDateOnly(dto.endDate)
          : null
        : existing.endDate
          ? parseDateOnly(existing.endDate)
          : null;

    if (endDate && startDate.getTime() > endDate.getTime()) {
      throw new BadRequestException('startDate cannot be after endDate.');
    }

    const shiftDefinitionId = dto.shiftDefinitionId ?? existing.shiftDefinitionId;

    const updated = await this.prisma.$transaction(async (tx) => {
      // Level 1 Lock: EmployeeProfile
      await tx.$queryRaw`
        SELECT id FROM employee_profiles WHERE user_id = ${existing.userId} FOR UPDATE
      `;

      if (dto.shiftDefinitionId) {
        const shiftDef = await tx.shiftDefinition.findUnique({
          where: { id: dto.shiftDefinitionId },
        });
        if (!shiftDef) {
          throw new NotFoundException(
            `Shift definition with ID "${dto.shiftDefinitionId}" not found.`,
          );
        }
      }

      // Level 2 Lock: Query all assignments for user
      const otherAssignments = await tx.$queryRaw<
        Array<{
          id: string;
          start_date: Date;
          end_date: Date | null;
        }>
      >`
        SELECT id, start_date, end_date
        FROM employee_shift_assignments
        WHERE user_id = ${existing.userId} AND id != ${assignmentId}
        FOR UPDATE
      `;

      for (const other of otherAssignments) {
        const otherStart = parseDateOnly(other.start_date);
        const otherEnd = other.end_date ? parseDateOnly(other.end_date) : null;

        if (intervalsOverlap(startDate, endDate, otherStart, otherEnd)) {
          throw new ConflictException(
            `Updated interval [${formatDateOnly(startDate)} to ${endDate ? formatDateOnly(endDate) : 'indefinite'}] overlaps with existing assignment ${other.id} [${formatDateOnly(otherStart)} to ${otherEnd ? formatDateOnly(otherEnd) : 'indefinite'}].`,
          );
        }
      }

      return tx.employeeShiftAssignment.update({
        where: { id: assignmentId },
        data: {
          shiftDefinitionId,
          startDate,
          endDate,
        },
        include: {
          shiftDefinition: true,
        },
      });
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.UPDATE,
      module: 'ATTENDANCE',
      entityType: 'EmployeeShiftAssignment',
      entityId: assignmentId,
      oldValues: {
        shiftDefinitionId: existing.shiftDefinitionId,
        startDate: formatDateOnly(existing.startDate),
        endDate: existing.endDate ? formatDateOnly(existing.endDate) : null,
      },
      newValues: {
        shiftDefinitionId: updated.shiftDefinitionId,
        startDate: formatDateOnly(updated.startDate),
        endDate: updated.endDate ? formatDateOnly(updated.endDate) : null,
      },
    });

    return formatShiftAssignment(updated);
  }

  /**
   * Deletes a shift assignment if no attendance records are linked to it.
   */
  async deleteShiftAssignment(
    assignmentId: string,
    actorUserId: string,
    actorUserType: string,
  ) {
    const assignment = await this.prisma.employeeShiftAssignment.findUnique({
      where: { id: assignmentId },
      include: {
        attendanceRecords: { take: 1 },
      },
    });

    if (!assignment) {
      throw new NotFoundException(`Shift assignment with ID "${assignmentId}" not found.`);
    }

    await this.accessService.assertSupervisorAccess(
      assignment.userId,
      actorUserId,
      actorUserType,
      'attendance.manage_shifts',
    );

    if (assignment.attendanceRecords.length > 0) {
      throw new BadRequestException(
        'Cannot delete shift assignment: Attendance records are linked to this assignment.',
      );
    }

    await this.prisma.employeeShiftAssignment.delete({
      where: { id: assignmentId },
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.DELETE,
      module: 'ATTENDANCE',
      entityType: 'EmployeeShiftAssignment',
      entityId: assignmentId,
      oldValues: {
        userId: assignment.userId,
        shiftDefinitionId: assignment.shiftDefinitionId,
        startDate: formatDateOnly(assignment.startDate),
        endDate: assignment.endDate ? formatDateOnly(assignment.endDate) : null,
      },
    });

    return { success: true, message: 'Shift assignment deleted successfully.' };
  }
}
