import type { Prisma } from '../../../generated/prisma/client';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { UserScopeService } from '../../users/services/user-scope.service';
import { AttendanceAccessService } from './attendance-access.service';
import { QueryCorrectionRequestsDto } from '../dto/query-correction-requests.dto';
import { parseDateOnly } from '../utils/attendance-calendar.util';
import { formatCorrectionRequest } from '../utils/attendance-correction-projection.util';

@Injectable()
export class AttendanceCorrectionQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UserScopeService,
    private readonly accessService: AttendanceAccessService,
  ) {}

  /**
   * Retrieves an employee's own correction requests.
   */
  async getMyRequests(userId: string, query: QueryCorrectionRequestsDto) {
    const { status, startDate, endDate, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.AttendanceCorrectionRequestWhereInput = { userId };
    if (status) where.status = status;
    if (startDate || endDate) {
      const attendanceDate: Prisma.DateTimeFilter<'AttendanceRecord'> = {};
      if (startDate) attendanceDate.gte = parseDateOnly(startDate);
      if (endDate) attendanceDate.lte = parseDateOnly(endDate);
      where.attendanceRecord = { attendanceDate };
    }

    const [items, total] = await Promise.all([
      this.prisma.attendanceCorrectionRequest.findMany({
        where,
        include: {
          session: true,
          attendanceRecord: {
            select: { id: true, attendanceDate: true, status: true },
          },
          evidenceVerification: true,
          reviewer: {
            select: { id: true, name: true, email: true, userCode: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.attendanceCorrectionRequest.count({ where }),
    ]);

    return {
      items: items.map((r) => formatCorrectionRequest(r)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Retrieves paginated correction requests scoped by the manager's effective data scope.
   */
  async getScopedRequests(
    actorUserId: string,
    actorUserType: string,
    query: QueryCorrectionRequestsDto,
  ) {
    const { userId, attendanceRecordId, status, startDate, endDate, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    if (userId) {
      await this.accessService.assertSupervisorAccess(
        userId,
        actorUserId,
        actorUserType,
        'attendance.review_correction',
      );
    }

    const userScopeWhere = await this.usersService.buildDataScopeWhere(
      actorUserId,
      actorUserType,
      'attendance.review_correction',
    );

    const where: Prisma.AttendanceCorrectionRequestWhereInput = {
      user: userScopeWhere,
    };
    if (userId) where.userId = userId;
    if (attendanceRecordId) where.attendanceRecordId = attendanceRecordId;
    if (status) where.status = status;
    if (startDate || endDate) {
      const attendanceDate: Prisma.DateTimeFilter<'AttendanceRecord'> = {};
      if (startDate) attendanceDate.gte = parseDateOnly(startDate);
      if (endDate) attendanceDate.lte = parseDateOnly(endDate);
      where.attendanceRecord = { attendanceDate };
    }

    const [items, total] = await Promise.all([
      this.prisma.attendanceCorrectionRequest.findMany({
        where,
        include: {
          user: {
            select: { id: true, name: true, email: true, userCode: true },
          },
          session: true,
          attendanceRecord: {
            select: { id: true, attendanceDate: true, status: true },
          },
          evidenceVerification: true,
          reviewer: {
            select: { id: true, name: true, email: true, userCode: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.attendanceCorrectionRequest.count({ where }),
    ]);

    return {
      items: items.map((r) => formatCorrectionRequest(r)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Retrieves full details of a specific correction request.
   */
  async getRequestById(
    requestId: string,
    actorUserId: string,
    actorUserType: string,
  ) {
    const request = await this.prisma.attendanceCorrectionRequest.findUnique({
      where: { id: requestId },
      include: {
        user: {
          select: { id: true, name: true, email: true, userCode: true },
        },
        session: true,
        attendanceRecord: {
          select: {
            id: true,
            attendanceDate: true,
            status: true,
            grossWorkingDurationSeconds: true,
            netWorkingDurationSeconds: true,
            verifiedOvertimeSeconds: true,
          },
        },
        evidenceVerification: true,
        reviewer: {
          select: { id: true, name: true, email: true, userCode: true },
        },
      },
    });

    if (!request) {
      throw new NotFoundException(
        `Attendance correction request "${requestId}" not found.`,
      );
    }

    // Owner can view; otherwise supervisor must have scope access
    if (request.userId !== actorUserId) {
      await this.accessService.assertSupervisorAccess(
        request.userId,
        actorUserId,
        actorUserType,
        'attendance.review_correction',
      );
    }

    return formatCorrectionRequest(request);
  }
}
