import type { Prisma } from '../../../generated/prisma/client';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { UserScopeService } from '../../users/services/user-scope.service';
import { AttendanceAccessService } from './attendance-access.service';
import { parseDateOnly } from '../utils/attendance-calendar.util';
import { QueryAnomaliesDto } from '../dto/query-anomalies.dto';

@Injectable()
export class AttendanceAnomalyQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UserScopeService,
    private readonly accessService: AttendanceAccessService,
  ) {}

  /**
   * Lists quarantined attendance anomalies with filters, pagination, and effective data scope enforcement.
   * Utilizes persisted anomaly classifications and lifecycle status.
   */
  async listAnomalies(
    query: QueryAnomaliesDto,
    actorUserId: string,
    actorUserType: string,
  ) {
    const {
      userId,
      departmentId,
      anomalyType,
      isResolved,
      startDate,
      endDate,
      page = 1,
      limit = 20,
    } = query;
    const skip = (page - 1) * limit;

    if (userId) {
      await this.accessService.assertSupervisorAccess(
        userId,
        actorUserId,
        actorUserType,
        'attendance.view_anomalies',
      );
    }

    const userScopeWhere = await this.usersService.buildDataScopeWhere(
      actorUserId,
      actorUserType,
      'attendance.view_anomalies',
    );

    const where: Omit<Prisma.AttendanceRecordWhereInput, 'user' | 'attendanceDate'> & {
      user: Prisma.UserWhereInput;
      attendanceDate?: Prisma.DateTimeFilter<'AttendanceRecord'>;
    } = {
      user: userScopeWhere,
    };

    if (userId) where.userId = userId;

    if (departmentId) {
      where.user = {
        ...where.user,
        departments: {
          some: { departmentId },
        },
      };
    }

    if (anomalyType) {
      where.OR = [
        { anomalyType },
        { anomalies: { some: { anomalyType } } },
      ];
    }

    if (isResolved === true) {
      where.hasIntegrityAnomaly = false;
      where.anomalyResolvedAt = { not: null };
    } else if (isResolved === false) {
      where.hasIntegrityAnomaly = true;
    } else {
      // By default show all active anomalies or past anomalies
      where.OR = [
        ...(where.OR || []),
        { hasIntegrityAnomaly: true },
        { anomalyResolvedAt: { not: null } },
      ];
    }

    if (startDate || endDate) {
      where.attendanceDate = {};
      if (startDate) where.attendanceDate.gte = parseDateOnly(startDate);
      if (endDate) where.attendanceDate.lte = parseDateOnly(endDate);
    }

    const [items, total] = await Promise.all([
      this.prisma.attendanceRecord.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              userCode: true,
              departments: {
                include: { department: { select: { id: true, name: true } } },
              },
            },
          },
          shiftDefinition: {
            select: { id: true, code: true, name: true },
          },
          anomalyResolvedBy: {
            select: { id: true, name: true, email: true, userCode: true },
          },
          reconciliationRun: {
            select: { id: true, startedAt: true, status: true },
          },
          anomalies: {
            include: {
              resolvedBy: {
                select: { id: true, name: true, email: true, userCode: true },
              },
            },
          },
        },
        orderBy: { attendanceDate: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.attendanceRecord.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Retrieves single anomaly details for an attendance record including persistent anomaly rows.
   */
  async getAnomalyDetails(
    recordId: string,
    actorUserId: string,
    actorUserType: string,
  ) {
    const record = await this.prisma.attendanceRecord.findUnique({
      where: { id: recordId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            userCode: true,
            departments: {
              include: { department: { select: { id: true, name: true } } },
            },
          },
        },
        shiftDefinition: true,
        sessions: { orderBy: { rawCheckInAt: 'asc' } },
        breaks: { orderBy: { startedAt: 'asc' } },
        anomalyResolvedBy: {
          select: { id: true, name: true, email: true, userCode: true },
        },
        reconciliationRun: true,
        corrections: { orderBy: { createdAt: 'desc' }, take: 5 },
        anomalies: {
          include: {
            resolvedBy: {
              select: { id: true, name: true, email: true, userCode: true },
            },
          },
          orderBy: { detectedAt: 'desc' },
        },
      },
    });

    if (!record) {
      throw new NotFoundException(
        `Attendance record with ID "${recordId}" not found.`,
      );
    }

    await this.accessService.assertSupervisorAccess(
      record.userId,
      actorUserId,
      actorUserType,
      'attendance.view_anomalies',
    );

    return record;
  }
}
