import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { AuditAction, WfhStatus } from '../../../generated/prisma/enums';
import { CreateWfhRequestDto } from '../dto/create-wfh-request.dto';
import { intervalsOverlap } from '../utils/attendance-interval.util';
import { parseDateOnly } from '../utils/attendance-calendar.util';
import { formatWfhRecord } from '../utils/attendance-wfh-projection.util';

@Injectable()
export class AttendanceWfhRequestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Submits a new WFH request with date-range validation and conflict prevention.
   */
  async createRequest(
    userId: string,
    dto: CreateWfhRequestDto,
    actorUserId: string,
  ) {
    const startDate = parseDateOnly(dto.startDate);
    const endDate = parseDateOnly(dto.endDate);

    if (startDate.getTime() > endDate.getTime()) {
      throw new BadRequestException('WFH startDate must be on or before endDate.');
    }

    // Prevent overlapping pending or approved WFH requests for this employee
    const existingRequests = await this.prisma.attendanceWfhRequest.findMany({
      where: {
        userId,
        status: {
          in: [WfhStatus.PENDING, WfhStatus.APPROVED],
        },
      },
    });

    for (const ex of existingRequests) {
      if (intervalsOverlap(startDate, endDate, ex.startDate, ex.endDate)) {
        throw new ConflictException(
          `An overlapping ${ex.status.toLowerCase()} WFH request (${ex.id}) already exists for the requested date range.`,
        );
      }
    }

    const created = await this.prisma.attendanceWfhRequest.create({
      data: {
        userId,
        startDate,
        endDate,
        reason: dto.reason.trim(),
        status: WfhStatus.PENDING,
      },
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.CREATE,
      module: 'ATTENDANCE',
      entityType: 'AttendanceWfhRequest',
      entityId: created.id,
      newValues: {
        userId,
        startDate: dto.startDate,
        endDate: dto.endDate,
        reason: dto.reason,
        status: WfhStatus.PENDING,
      },
    });

    return formatWfhRecord(created);
  }

  /**
   * Cancels an employee's own pending WFH request under Level 6 lock.
   */
  async cancelRequest(requestId: string, userId: string) {
    const request = await this.prisma.attendanceWfhRequest.findUnique({
      where: { id: requestId },
    });
    if (!request) {
      throw new NotFoundException(`WFH request with ID "${requestId}" not found.`);
    }

    if (request.userId !== userId) {
      throw new ForbiddenException(
        'You can only cancel your own WFH requests.',
      );
    }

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
          'Only pending WFH requests can be cancelled.',
        );
      }

      return tx.attendanceWfhRequest.update({
        where: { id: requestId },
        data: {
          status: WfhStatus.CANCELLED,
        },
      });
    });

    await this.auditService.logAudit({
      actorUserId: userId,
      action: AuditAction.UPDATE,
      module: 'ATTENDANCE',
      entityType: 'AttendanceWfhRequest',
      entityId: updated.id,
      newValues: {
        status: WfhStatus.CANCELLED,
      },
    });

    return formatWfhRecord(updated);
  }
}
