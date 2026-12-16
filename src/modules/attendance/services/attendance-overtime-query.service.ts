import type { Prisma } from '../../../generated/prisma/client';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { UserScopeService } from '../../users/services/user-scope.service';
import { AttendanceAccessService } from './attendance-access.service';
import { QueryOvertimeRequestsDto } from '../dto/query-overtime-requests.dto';
import { parseDateOnly } from '../utils/attendance-calendar.util';
import { formatOvertimeRequest } from '../utils/attendance-overtime-projection.util';

@Injectable()
export class AttendanceOvertimeQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UserScopeService,
    private readonly accessService: AttendanceAccessService,
  ) {}

  /**
   * Retrieves an employee's own overtime request history.
   */
  async getMyRequests(userId: string, query: QueryOvertimeRequestsDto) {
    const { status, startDate, endDate, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.AttendanceOvertimeRequestWhereInput = { userId };
    if (status) where.status = status;
    if (startDate || endDate) {
      where.attendanceDate = {};
      if (startDate) where.attendanceDate.gte = parseDateOnly(startDate);
      if (endDate) where.attendanceDate.lte = parseDateOnly(endDate);
    }

    const [items, total] = await Promise.all([
      this.prisma.attendanceOvertimeRequest.findMany({
        where,
        orderBy: { attendanceDate: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.attendanceOvertimeRequest.count({ where }),
    ]);

    return {
      items: items.map((req) => formatOvertimeRequest(req)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Retrieves paginated overtime requests scoped by the manager's effective data scope.
   */
  async getScopedRequests(
    actorUserId: string,
    actorUserType: string,
    query: QueryOvertimeRequestsDto,
  ) {
    const { userId, status, startDate, endDate, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    if (userId) {
      await this.accessService.assertSupervisorAccess(
        userId,
        actorUserId,
        actorUserType,
        'attendance.view_overtime',
      );
    }

    const userScopeWhere = await this.usersService.buildDataScopeWhere(
      actorUserId,
      actorUserType,
      'attendance.view_overtime',
    );

    const where: Prisma.AttendanceOvertimeRequestWhereInput = {
      user: userScopeWhere,
    };
    if (userId) where.userId = userId;
    if (status) where.status = status;
    if (startDate || endDate) {
      where.attendanceDate = {};
      if (startDate) where.attendanceDate.gte = parseDateOnly(startDate);
      if (endDate) where.attendanceDate.lte = parseDateOnly(endDate);
    }

    const [items, total] = await Promise.all([
      this.prisma.attendanceOvertimeRequest.findMany({
        where,
        include: {
          user: {
            select: { id: true, name: true, email: true, userCode: true },
          },
          reviewer: {
            select: { id: true, name: true, email: true, userCode: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.attendanceOvertimeRequest.count({ where }),
    ]);

    return {
      items: items.map((req) => formatOvertimeRequest(req)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }
}
