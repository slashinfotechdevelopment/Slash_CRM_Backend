import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { AttendanceAccessService } from './attendance-access.service';
import { AttendanceCalculationService } from './attendance-calculation.service';
import { AuditAction, OvertimeApprovalStatus } from '../../../generated/prisma/enums';
import { ApproveOvertimeRequestDto } from '../dto/approve-overtime-request.dto';
import { RejectOvertimeRequestDto } from '../dto/reject-overtime-request.dto';
import { formatOvertimeRequest } from '../utils/attendance-overtime-projection.util';

@Injectable()
export class AttendanceOvertimeReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly accessService: AttendanceAccessService,
    private readonly calculationService: AttendanceCalculationService,
  ) {}

  /**
   * Approves a pending overtime request under the 8-level lock hierarchy and updates attendance totals if a record exists.
   */
  async approveRequest(
    requestId: string,
    actorUserId: string,
    actorUserType: string,
    dto: ApproveOvertimeRequestDto = {},
  ) {
    const request = await this.prisma.attendanceOvertimeRequest.findUnique({
      where: { id: requestId },
    });
    if (!request) {
      throw new NotFoundException(`Overtime request with ID "${requestId}" not found.`);
    }

    // 1. Prevent self-approval
    if (request.userId === actorUserId) {
      throw new ForbiddenException(
        'Self-approval of overtime requests is strictly prohibited.',
      );
    }

    // 2. Enforce supervisor data scope
    await this.accessService.assertSupervisorAccess(
      request.userId,
      actorUserId,
      actorUserType,
      'attendance.approve_overtime',
    );

    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      // Find matching attendance record on this date if exists
      const record = await tx.attendanceRecord.findUnique({
        where: {
          unique_user_daily_attendance: {
            userId: request.userId,
            attendanceDate: request.attendanceDate,
          },
        },
        select: { id: true },
      });

      // Level 3-8 Hierarchy Locks:
      if (record) {
        // Strictly follow 8-level lock hierarchy:
        // Level 3 (AttendanceRecord) -> Level 5 (AttendanceOvertimeRequest) -> Level 7 (AttendanceSession) -> Level 8 (AttendanceBreak)
        await this.calculationService.acquireHierarchyLocks(
          tx,
          record.id,
          request.userId,
          request.attendanceDate,
        );
      } else {
        // If no attendance record exists, acquire Level 5 Lock on the request
        await tx.$queryRaw`
          SELECT id FROM attendance_overtime_requests WHERE id = ${requestId} FOR UPDATE
        `;
      }

      // Re-read request state under lock
      const current = await tx.attendanceOvertimeRequest.findUniqueOrThrow({
        where: { id: requestId },
      });

      if (current.status !== OvertimeApprovalStatus.PENDING) {
        throw new BadRequestException(
          `Overtime request is no longer pending (current status: ${current.status}).`,
        );
      }

      const totalRequestedMinutes = Math.floor(
        (current.endTime.getTime() - current.startTime.getTime()) / 60000,
      );
      const approvedMinutes =
        dto.approvedMinutes ??
        dto.approvedDurationMinutes ??
        totalRequestedMinutes;

      const updated = await tx.attendanceOvertimeRequest.update({
        where: { id: requestId },
        data: {
          status: OvertimeApprovalStatus.APPROVED,
          approvedDurationMinutes: approvedMinutes,
          reviewedByUserId: actorUserId,
          reviewedAt: now,
        },
      });

      // If an attendance record exists, trigger deterministic interval recalculation
      let recalculatedRecord = null;
      if (record) {
        const { record: rec } =
          await this.calculationService.recalculateAndPersist(
            record.id,
            { actorUserId, skipLocking: true },
            tx,
          );
        recalculatedRecord = rec;
      }

      return { updated, recalculatedRecord };
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.UPDATE,
      module: 'ATTENDANCE',
      entityType: 'AttendanceOvertimeRequest',
      entityId: result.updated.id,
      newValues: {
        status: OvertimeApprovalStatus.APPROVED,
        approvedDurationMinutes: result.updated.approvedDurationMinutes,
        reviewedByUserId: actorUserId,
        reviewedAt: now.toISOString(),
      },
    });

    return formatOvertimeRequest(result.updated);
  }

  /**
   * Rejects a pending overtime request under Level 5 lock.
   */
  async rejectRequest(
    requestId: string,
    actorUserId: string,
    actorUserType: string,
    dto: RejectOvertimeRequestDto = {},
  ) {
    const request = await this.prisma.attendanceOvertimeRequest.findUnique({
      where: { id: requestId },
    });
    if (!request) {
      throw new NotFoundException(`Overtime request with ID "${requestId}" not found.`);
    }

    // 1. Prevent self-rejection / self-review
    if (request.userId === actorUserId) {
      throw new ForbiddenException(
        'Self-approval or self-review of overtime requests is strictly prohibited.',
      );
    }

    // 2. Enforce supervisor data scope
    await this.accessService.assertSupervisorAccess(
      request.userId,
      actorUserId,
      actorUserType,
      'attendance.approve_overtime',
    );

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      // Level 5 Lock: AttendanceOvertimeRequest
      await tx.$queryRaw`
        SELECT id FROM attendance_overtime_requests WHERE id = ${requestId} FOR UPDATE
      `;

      const current = await tx.attendanceOvertimeRequest.findUniqueOrThrow({
        where: { id: requestId },
      });

      if (current.status !== OvertimeApprovalStatus.PENDING) {
        throw new BadRequestException(
          `Overtime request is no longer pending (current status: ${current.status}).`,
        );
      }

      return tx.attendanceOvertimeRequest.update({
        where: { id: requestId },
        data: {
          status: OvertimeApprovalStatus.REJECTED,
          reviewedByUserId: actorUserId,
          reviewedAt: now,
        },
      });
    });

    const effectiveNotes =
      dto.managerNotes ||
      dto.rejectionReason ||
      dto.reason ||
      dto.remarks ||
      dto.notes ||
      null;

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.UPDATE,
      module: 'ATTENDANCE',
      entityType: 'AttendanceOvertimeRequest',
      entityId: updated.id,
      newValues: {
        status: OvertimeApprovalStatus.REJECTED,
        managerNotes: effectiveNotes,
        rejectionReason: effectiveNotes,
        reviewedByUserId: actorUserId,
        reviewedAt: now.toISOString(),
      },
    });

    return formatOvertimeRequest(updated);
  }
}
