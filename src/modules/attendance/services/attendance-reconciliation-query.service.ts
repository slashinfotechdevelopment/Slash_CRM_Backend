import type { Prisma } from '../../../generated/prisma/client';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AttendanceAccessService } from './attendance-access.service';
import { parseDateOnly } from '../utils/attendance-calendar.util';
import { QueryReconciliationRunsDto } from '../dto/query-reconciliation-runs.dto';

@Injectable()
export class AttendanceReconciliationQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: AttendanceAccessService,
  ) {}

  /**
   * Retrieves paginated reconciliation runs with optional status and date filters.
   */
  async listRuns(
    query: QueryReconciliationRunsDto,
    _actorUserId: string,
    _actorUserType: string,
  ) {
    const { targetDate, status, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.AttendanceReconciliationRunWhereInput = {};
    if (targetDate) {
      where.targetDate = parseDateOnly(targetDate);
    }
    if (status) {
      where.status = status;
    }

    const [items, total] = await Promise.all([
      this.prisma.attendanceReconciliationRun.findMany({
        where,
        include: {
          triggeredBy: {
            select: { id: true, name: true, email: true, userCode: true },
          },
        },
        orderBy: { startedAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.attendanceReconciliationRun.count({ where }),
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
   * Retrieves details of a single reconciliation run including processed records and anomalies.
   */
  async getRunDetails(
    runId: string,
    _actorUserId: string,
    _actorUserType: string,
  ) {
    const run = await this.prisma.attendanceReconciliationRun.findUnique({
      where: { id: runId },
      include: {
        triggeredBy: {
          select: { id: true, name: true, email: true, userCode: true },
        },
        records: {
          select: {
            id: true,
            userId: true,
            attendanceDate: true,
            status: true,
            hasIntegrityAnomaly: true,
            anomalyType: true,
            anomalyDetails: true,
            reconciledAt: true,
            user: {
              select: { id: true, name: true, email: true, userCode: true },
            },
          },
        },
        anomalies: {
          include: {
            resolvedBy: {
              select: { id: true, name: true, email: true, userCode: true },
            },
          },
        },
      },
    });

    if (!run) {
      throw new NotFoundException(
        `Reconciliation run with ID "${runId}" not found.`,
      );
    }

    return run;
  }

  /**
   * Queries reconciliation and anomaly status for a specific user and attendance date.
   */
  async getReconciliationStatus(
    userId: string,
    dateStr: string,
    actorUserId: string,
    actorUserType: string,
  ) {
    await this.accessService.assertSupervisorAccess(
      userId,
      actorUserId,
      actorUserType,
      'attendance.view',
    );

    const attendanceDate = parseDateOnly(dateStr);

    const record = await this.prisma.attendanceRecord.findUnique({
      where: {
        unique_user_daily_attendance: {
          userId,
          attendanceDate,
        },
      },
      include: {
        reconciliationRun: true,
        anomalyResolvedBy: {
          select: { id: true, name: true, email: true, userCode: true },
        },
        anomalies: {
          include: {
            resolvedBy: {
              select: { id: true, name: true, email: true, userCode: true },
            },
          },
        },
      },
    });

    if (!record) {
      return {
        userId,
        date: dateStr,
        isReconciled: false,
        status: null,
        record: null,
      };
    }

    return {
      userId,
      date: dateStr,
      recordId: record.id,
      isReconciled: record.reconciledAt !== null,
      reconciledAt: record.reconciledAt,
      status: record.status,
      hasIntegrityAnomaly: record.hasIntegrityAnomaly,
      anomalyType: record.anomalyType,
      anomalyDetails: record.anomalyDetails,
      anomalyDetectedAt: record.anomalyDetectedAt,
      anomalyResolvedAt: record.anomalyResolvedAt,
      anomalyResolvedBy: record.anomalyResolvedBy,
      reconciliationRunId: record.reconciliationRunId,
      anomalies: record.anomalies,
    };
  }
}
