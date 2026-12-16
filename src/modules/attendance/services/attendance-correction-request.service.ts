import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { AttendanceCorrectionStatus, AuditAction, LeaveRequestStatus } from '../../../generated/prisma/enums';
import { CorrectionType, CreateCorrectionRequestDto } from '../dto/create-correction-request.dto';
import { parseDateOnly } from '../utils/attendance-calendar.util';
import { AttendanceCorrectionRecordService } from './attendance-correction-record.service';
import { correctionTimestamps } from '../utils/attendance-correction-time.util';
import { formatCorrectionRequest } from '../utils/attendance-correction-projection.util';

@Injectable()
export class AttendanceCorrectionRequestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly correctionRecord: AttendanceCorrectionRecordService,
  ) {}

  /**
   * Submits a new attendance correction request with timestamp and session validation.
   */
  async createRequest(
    userId: string,
    dto: CreateCorrectionRequestDto,
    actorUserId: string,
  ) {
    if (userId !== actorUserId) {
      throw new ForbiddenException(
        'You can only submit attendance correction requests for yourself.',
      );
    }

    const attendanceDate = parseDateOnly(dto.attendanceDate);
    const { reqIn, reqOut } = correctionTimestamps(dto);

    // Invariant: Verify correction requests cannot improperly override approved leave
    const approvedLeave = await this.prisma.leaveRequest.findFirst({
      where: {
        userId,
        status: LeaveRequestStatus.APPROVED,
        startDate: { lte: attendanceDate },
        endDate: { gte: attendanceDate },
      },
      include: { leaveType: true },
    });

    if (approvedLeave) {
      if (!approvedLeave.isHalfDay) {
        throw new BadRequestException(
          `Cannot submit attendance punch correction on ${dto.attendanceDate}: An approved full-day leave (${approvedLeave.leaveType.name}, Request #${approvedLeave.requestNumber}) is active for this date. You must cancel the approved leave first.`,
        );
      }
    }

    const record = await this.correctionRecord.loadForRequest(userId, attendanceDate, dto.attendanceDate);

    let resolvedSessionId: string | null = dto.attendanceSessionId ?? null;
    let breakCorrectionData: any = null;

    if (dto.correctionType === CorrectionType.INCORRECT_BREAK || dto.attendanceBreakId) {
      if (!dto.attendanceBreakId) {
        throw new BadRequestException('attendanceBreakId is required when correcting a break.');
      }
      if (!dto.requestedBreakStartedAt || !dto.requestedBreakEndedAt) {
        throw new BadRequestException(
          'Both requestedBreakStartedAt and requestedBreakEndedAt are required for break correction.',
        );
      }
      const bStart = new Date(dto.requestedBreakStartedAt);
      const bEnd = new Date(dto.requestedBreakEndedAt);
      if (isNaN(bStart.getTime()) || isNaN(bEnd.getTime())) {
        throw new BadRequestException('Invalid break timestamp format.');
      }
      if (bStart.getTime() >= bEnd.getTime()) {
        throw new BadRequestException(
          'requestedBreakStartedAt must be strictly before requestedBreakEndedAt.',
        );
      }

      // Verify break ownership on record and employee
      const targetBreak = await this.prisma.attendanceBreak.findUnique({
        where: {
          unique_break_record_user_composite: {
            id: dto.attendanceBreakId,
            attendanceRecordId: record.id,
            userId,
          },
        },
      });
      if (!targetBreak) {
        throw new BadRequestException(
          `Attendance break "${dto.attendanceBreakId}" does not belong to this attendance record or user.`,
        );
      }

      // Verify break containment within session
      let session: any = null;
      if (dto.attendanceSessionId) {
        session = await this.prisma.attendanceSession.findUnique({
          where: {
            unique_session_record_user_composite: {
              id: dto.attendanceSessionId,
              attendanceRecordId: record.id,
              userId,
            },
          },
        });
        if (!session) {
          throw new BadRequestException(
            `Attendance session "${dto.attendanceSessionId}" does not belong to this attendance record or user.`,
          );
        }
      } else {
        // Find session on record containing this break
        const sessions = await this.prisma.attendanceSession.findMany({
          where: { attendanceRecordId: record.id, userId },
        });
        session = sessions.find((s) => {
          const sIn = s.checkInAt ?? s.rawCheckInAt;
          const sOut = s.checkOutAt ?? s.rawCheckOutAt;
          return sIn && sOut && sIn.getTime() <= bStart.getTime() && bEnd.getTime() <= sOut.getTime();
        });
      }

      if (!session) {
        throw new BadRequestException(
          'Corrected break must be fully contained within an attendance session on this date.',
        );
      }
      const sIn = session.checkInAt ?? session.rawCheckInAt;
      const sOut = session.checkOutAt ?? session.rawCheckOutAt;
      if (!sIn || !sOut || sIn.getTime() > bStart.getTime() || bEnd.getTime() > sOut.getTime()) {
        throw new BadRequestException(
          'Corrected break must be fully contained within the attendance session.',
        );
      }
      resolvedSessionId = session.id;

      // Prevent overlapping breaks
      const existingBreaks = await this.prisma.attendanceBreak.findMany({
        where: { attendanceRecordId: record.id },
      });
      for (const eb of existingBreaks) {
        if (eb.id !== targetBreak.id) {
          const ebEnd = eb.endedAt ?? new Date();
          if (eb.startedAt.getTime() < bEnd.getTime() && ebEnd.getTime() > bStart.getTime()) {
            throw new BadRequestException(
              'Corrected break interval overlaps with another existing break on this date.',
            );
          }
        }
      }

      breakCorrectionData = {
        attendanceBreakId: targetBreak.id,
        requestedBreakStartedAt: bStart.toISOString(),
        requestedBreakEndedAt: bEnd.toISOString(),
        originalStartedAt: targetBreak.startedAt.toISOString(),
        originalEndedAt: targetBreak.endedAt?.toISOString() ?? null,
      };
    } else if (dto.attendanceSessionId) {
      // Validate session ownership if attendanceSessionId is supplied
      const session = await this.prisma.attendanceSession.findUnique({
        where: {
          unique_session_record_user_composite: {
            id: dto.attendanceSessionId,
            attendanceRecordId: record.id,
            userId,
          },
        },
      });

      if (!session) {
        throw new BadRequestException(
          `Attendance session "${dto.attendanceSessionId}" does not belong to this attendance record or user.`,
        );
      }

      if (dto.correctionType === CorrectionType.MISSED_CHECK_IN && !reqIn) {
        throw new BadRequestException(
          'requestedCheckInAt is required when correcting a missed check-in.',
        );
      }
      if (dto.correctionType === CorrectionType.MISSED_CHECK_OUT && !reqOut) {
        throw new BadRequestException(
          'requestedCheckOutAt is required when correcting a missed check-out.',
        );
      }

      const effIn = reqIn ?? session.checkInAt ?? session.rawCheckInAt;
      const effOut = reqOut ?? session.checkOutAt ?? session.rawCheckOutAt;
      if (effIn && effOut && effIn.getTime() >= effOut.getTime()) {
        throw new BadRequestException(
          'requestedCheckInAt must be strictly before checkOutAt.',
        );
      }
    } else {
      // Missing session: both checkIn and checkOut are strictly required
      if (!reqIn || !reqOut) {
        throw new BadRequestException(
          'Both requestedCheckInAt and requestedCheckOutAt are required when correcting a missing session.',
        );
      }
    }

    // Wrap duplicate check and creation in transaction with Level 3 & Level 4 locks
    const created = await this.prisma.$transaction(async (tx) => {
      // Level 3 Lock: AttendanceRecord
      await tx.$queryRaw`
        SELECT id FROM attendance_records WHERE id = ${record.id} FOR UPDATE
      `;

      // Level 4 Lock: AttendanceCorrectionRequest (locking read prevents concurrent duplicate creation)
      await tx.$queryRaw`
        SELECT id FROM attendance_correction_requests
        WHERE attendance_record_id = ${record.id}
        ORDER BY id ASC
        FOR UPDATE
      `;

      // Check existing pending requests
      const pendingRequests = await tx.attendanceCorrectionRequest.findMany({
        where: {
          attendanceRecordId: record.id,
          userId,
          status: AttendanceCorrectionStatus.PENDING,
        },
      });

      for (const p of pendingRequests) {
        if (breakCorrectionData) {
          const meta = p.evidenceMetadata as any;
          if (meta?.breakCorrection?.attendanceBreakId === breakCorrectionData.attendanceBreakId) {
            throw new ConflictException(
              `A pending correction request (${p.id}) already exists for this break.`,
            );
          }
        } else {
          if (p.attendanceSessionId === resolvedSessionId) {
            throw new ConflictException(
              `A pending correction request (${p.id}) already exists for this attendance session/record.`,
            );
          }
        }
      }

      return tx.attendanceCorrectionRequest.create({
        data: {
          attendanceRecordId: record.id,
          userId,
          attendanceSessionId: resolvedSessionId,
          requestedCheckInAt: reqIn,
          requestedCheckOutAt: reqOut,
          reason: dto.reason.trim(),
          evidenceMetadata: {
            ...dto.evidenceMetadata,
            correctionType: dto.correctionType,
            ...(breakCorrectionData ? { breakCorrection: breakCorrectionData } : {}),
          },
          status: AttendanceCorrectionStatus.PENDING,
        },
        include: {
          session: true,
          attendanceRecord: {
            select: { attendanceDate: true },
          },
        },
      });
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.CREATE,
      module: 'ATTENDANCE',
      entityType: 'AttendanceCorrectionRequest',
      entityId: created.id,
      newValues: {
        userId,
        attendanceRecordId: record.id,
        attendanceSessionId: dto.attendanceSessionId,
        correctionType: dto.correctionType,
        requestedCheckInAt: reqIn?.toISOString() ?? null,
        requestedCheckOutAt: reqOut?.toISOString() ?? null,
        reason: dto.reason,
        status: AttendanceCorrectionStatus.PENDING,
      },
    });

    return formatCorrectionRequest(created);
  }

  /**
   * Cancels an employee's own pending correction request.
   */
  async cancelRequest(requestId: string, actorUserId: string) {
    const request = await this.prisma.attendanceCorrectionRequest.findUnique({
      where: { id: requestId },
    });
    if (!request) {
      throw new NotFoundException(
        `Attendance correction request "${requestId}" not found.`,
      );
    }

    if (request.userId !== actorUserId) {
      throw new ForbiddenException(
        'You can only cancel your own correction requests.',
      );
    }

    if (request.status !== AttendanceCorrectionStatus.PENDING) {
      throw new BadRequestException(
        `Correction request is no longer pending (current status: ${request.status}).`,
      );
    }

    const updated = await this.prisma.attendanceCorrectionRequest.update({
      where: { id: requestId },
      data: {
        status: AttendanceCorrectionStatus.CANCELLED,
      },
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.UPDATE,
      module: 'ATTENDANCE',
      entityType: 'AttendanceCorrectionRequest',
      entityId: requestId,
      oldValues: { status: AttendanceCorrectionStatus.PENDING },
      newValues: { status: AttendanceCorrectionStatus.CANCELLED },
    });

    return formatCorrectionRequest(updated);
  }
}
