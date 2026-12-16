import type { Prisma } from '../../../generated/prisma/client';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { UserScopeService } from '../../users/services/user-scope.service';
import { AttendanceAccessService } from './attendance-access.service';
import { QueryWfhRequestsDto } from '../dto/query-wfh-requests.dto';
import { parseDateOnly } from '../utils/attendance-calendar.util';
import { formatWfhRecord } from '../utils/attendance-wfh-projection.util';

@Injectable()
export class AttendanceWfhQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UserScopeService,
    private readonly accessService: AttendanceAccessService,
  ) {}

  /**
   * Retrieves an employee's own WFH requests.
   */
  async getMyRequests(userId: string, query: QueryWfhRequestsDto) {
    const { status, startDate, endDate, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.AttendanceWfhRequestWhereInput = { userId };
    if (status) where.status = status;
    if (startDate) where.endDate = { gte: parseDateOnly(startDate) };
    if (endDate) where.startDate = { lte: parseDateOnly(endDate) };

    const [items, total] = await Promise.all([
      this.prisma.attendanceWfhRequest.findMany({
        where,
        orderBy: { startDate: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.attendanceWfhRequest.count({ where }),
    ]);

    return {
      items: items.map((wfh) => formatWfhRecord(wfh)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Retrieves paginated WFH requests scoped by the manager's effective data scope.
   */
  async getScopedRequests(
    actorUserId: string,
    actorUserType: string,
    query: QueryWfhRequestsDto,
  ) {
    const { userId, status, startDate, endDate, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    if (userId) {
      await this.accessService.assertSupervisorAccess(
        userId,
        actorUserId,
        actorUserType,
        'attendance.view_wfh',
      );
    }

    const userScopeWhere = await this.usersService.buildDataScopeWhere(
      actorUserId,
      actorUserType,
      'attendance.view_wfh',
    );

    const where: Prisma.AttendanceWfhRequestWhereInput = {
      user: userScopeWhere,
    };
    if (userId) where.userId = userId;
    if (status) where.status = status;
    if (startDate) where.endDate = { gte: parseDateOnly(startDate) };
    if (endDate) where.startDate = { lte: parseDateOnly(endDate) };

    const [items, total] = await Promise.all([
      this.prisma.attendanceWfhRequest.findMany({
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
      this.prisma.attendanceWfhRequest.count({ where }),
    ]);

    return {
      items: items.map((wfh) => formatWfhRecord(wfh)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }
}
