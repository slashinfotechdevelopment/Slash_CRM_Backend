import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { AttendanceAccessService } from './attendance-access.service';
import { AuditAction, WfhStatus } from '../../../generated/prisma/enums';
import { RejectWfhRequestDto } from '../dto/reject-wfh-request.dto';
import { formatWfhRecord } from '../utils/attendance-wfh-projection.util';

@Injectable()
export class AttendanceWfhReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly accessService: AttendanceAccessService,
  ) {}

  /**
   * Approves a pending WFH request under Level 6 lock.
   * Note: WFH approval authorizes remote work; it does NOT automatically create
   * attendance sessions or mark an employee present.
   */
  async approveRequest(
    requestId: string,
    actorUserId: string,
    actorUserType: string,
  ) {
    const request = await this.prisma.attendanceWfhRequest.findUnique({
      where: { id: requestId },
    });
    if (!request) {
      throw new NotFoundException(`WFH request with ID "${requestId}" not found.`);
    }

    // 1. Prevent self-approval
    if (request.userId === actorUserId) {
      throw new ForbiddenException(
        'Self-approval of WFH requests is strictly prohibited.',
      );
    }

    // 2. Enforce supervisor data scope
    await this.accessService.assertSupervisorAccess(
      request.userId,
      actorUserId,
      actorUserType,
      'attendance.approve_wfh',
    );

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      // Level 6 Lock: AttendanceWfhRequest
      await tx.$queryRaw`
        SELECT id FROM attendance_wfh_requests WHERE id = ${requestId} FOR UPDATE
      `;

      const current = await tx.attendanceWfhRequest.findUniqueOrThrow({
        where: { id: requestId },
      });

      if (current.status !== WfhStatus.PENDING) {
        throw new BadRequestException(
          `WFH request is no longer pending (current status: ${current.status}).`,
        );
      }

      return tx.attendanceWfhRequest.update({
        where: { id: requestId },
        data: {
          status: WfhStatus.APPROVED,
          reviewedByUserId: actorUserId,
          reviewedAt: now,
        },
      });
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.UPDATE,
      module: 'ATTENDANCE',
      entityType: 'AttendanceWfhRequest',
      entityId: updated.id,
      newValues: {
        status: WfhStatus.APPROVED,
        reviewedByUserId: actorUserId,
        reviewedAt: now.toISOString(),
      },
    });

    return formatWfhRecord(updated);
  }

  /**
   * Rejects a pending WFH request under Level 6 lock.
   */
  async rejectRequest(
    requestId: string,
    actorUserId: string,
    actorUserType: string,
    dto: RejectWfhRequestDto = {},
  ) {
    const request = await this.prisma.attendanceWfhRequest.findUnique({
      where: { id: requestId },
    });
    if (!request) {
      throw new NotFoundException(`WFH request with ID "${requestId}" not found.`);
    }

    // 1. Prevent self-review
    if (request.userId === actorUserId) {
      throw new ForbiddenException(
        'Self-approval or self-review of WFH requests is strictly prohibited.',
      );
    }

    // 2. Enforce supervisor data scope
    await this.accessService.assertSupervisorAccess(
      request.userId,
      actorUserId,
      actorUserType,
      'attendance.approve_wfh',
    );

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      // Level 6 Lock: AttendanceWfhRequest
      await tx.$queryRaw`
        SELECT id FROM attendance_wfh_requests WHERE id = ${requestId} FOR UPDATE
      `;

      const current = await tx.attendanceWfhRequest.findUniqueOrThrow({
        where: { id: requestId },
      });

      if (current.status !== WfhStatus.PENDING) {
        throw new BadRequestException(
          `WFH request is no longer pending (current status: ${current.status}).`,
        );
      }

      return tx.attendanceWfhRequest.update({
        where: { id: requestId },
        data: {
          status: WfhStatus.REJECTED,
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
      entityType: 'AttendanceWfhRequest',
      entityId: updated.id,
      newValues: {
        status: WfhStatus.REJECTED,
        managerNotes: effectiveNotes,
        rejectionReason: effectiveNotes,
        reviewedByUserId: actorUserId,
        reviewedAt: now.toISOString(),
      },
    });

    return formatWfhRecord(updated);
  }
}
