import { Injectable, NotFoundException } from '@nestjs/common';
import { LeaveRequestStatus } from '../../../generated/prisma/enums';
import { Prisma } from '../../../generated/prisma/client';
import { QueryLeaveCalendarDto, QueryLeaveReportDto, QueryLeaveRequestsDto } from '../dto/query-leave.dto';
import { calculateAvailableBalance, parseDateOnly } from '../utils/leave.util';
import { PrismaService } from '../../../database/prisma.service';

@Injectable()
export class LeaveQueryService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Retrieves all leave requests matching filter criteria.
   */
  async getLeaveRequests(query: QueryLeaveRequestsDto) {
    const { userId, status, leaveTypeId, startDate, endDate, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.LeaveRequestWhereInput = {};
    if (userId) where.userId = userId;
    if (status) where.status = status;
    if (leaveTypeId) where.leaveTypeId = leaveTypeId;
    if (startDate || endDate) {
      where.startDate = {};
      if (startDate) where.startDate.gte = parseDateOnly(startDate);
      if (endDate) where.startDate.lte = parseDateOnly(endDate);
    }

    const [items, total] = await Promise.all([
      this.prisma.leaveRequest.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, name: true, email: true, userCode: true } },
          reviewer: { select: { id: true, name: true, userCode: true } },
          canceller: { select: { id: true, name: true, userCode: true } },
          leaveType: true,
          approvals: { include: { approver: { select: { id: true, name: true, userCode: true } } } },
          cancellationRequests: true,
        },
      }),
      this.prisma.leaveRequest.count({ where }),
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
   * Retrieves a single leave request by ID with complete audit & approval details.
   */
  async getLeaveRequestById(id: string) {
    const request = await this.prisma.leaveRequest.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            userCode: true,
            departments: { include: { department: true } },
          },
        },
        reviewer: { select: { id: true, name: true, userCode: true } },
        canceller: { select: { id: true, name: true, userCode: true } },
        leaveType: true,
        policyVersion: true,
        attachmentMedia: true,
        approvals: {
          orderBy: { level: 'asc' },
          include: { approver: { select: { id: true, name: true, userCode: true } } },
        },
        cancellationRequests: {
          orderBy: { createdAt: 'desc' },
          include: {
            requestedBy: { select: { id: true, name: true, userCode: true } },
            reviewer: { select: { id: true, name: true, userCode: true } },
          },
        },
        transactions: {
          orderBy: { createdAt: 'desc' },
          include: { createdBy: { select: { id: true, name: true, userCode: true } } },
        },
      },
    });

    if (!request) {
      throw new NotFoundException('The requested leave application could not be found.');
    }

    return request;
  }

  /**
   * Leave Calendar: Returns all approved and pending leaves within the date range.
   */
  async getLeaveCalendar(query: QueryLeaveCalendarDto) {
    const startDate = query.startDate ? parseDateOnly(query.startDate) : new Date();
    const endDate = query.endDate
      ? parseDateOnly(query.endDate)
      : new Date(startDate.getTime() + 30 * 24 * 60 * 60 * 1000);

    const where: Prisma.LeaveRequestWhereInput = {
      status: { in: [LeaveRequestStatus.APPROVED, LeaveRequestStatus.PENDING] },
      startDate: { lte: endDate },
      endDate: { gte: startDate },
    };

    if (query.departmentId) {
      where.user = {
        departments: {
          some: { departmentId: query.departmentId },
        },
      };
    }

    return this.prisma.leaveRequest.findMany({
      where,
      orderBy: { startDate: 'asc' },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            userCode: true,
            departments: { include: { department: true } },
          },
        },
        leaveType: true,
      },
    });
  }

  /**
   * Leave Reports: Summarizes leave balance and usage metrics.
   */
  async getLeaveReportSummary(query: QueryLeaveReportDto) {
    const year = query.year ?? new Date().getFullYear();
    const where: Prisma.LeaveBalanceWhereInput = { year };

    if (query.departmentId) {
      where.user = {
        departments: {
          some: { departmentId: query.departmentId },
        },
      };
    }

    const balances = await this.prisma.leaveBalance.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            userCode: true,
            departments: { include: { department: true } },
          },
        },
        leaveType: true,
      },
      orderBy: [{ user: { name: 'asc' } }, { leaveType: { name: 'asc' } }],
    });

    return balances.map((b) => {
      const allocated = Number(b.allocatedDays);
      const carried = Number(b.carriedForward);
      const adjusted = Number(b.adjustedDays);
      const used = Number(b.usedDays);
      const pending = Number(b.pendingDays);
      const available = calculateAvailableBalance(allocated, carried, adjusted, used, pending);

      return {
        userId: b.userId,
        userName: b.user.name,
        userCode: b.user.userCode,
        departments: b.user.departments.map((d) => d.department.name),
        leaveTypeId: b.leaveTypeId,
        leaveTypeName: b.leaveType.name,
        leaveTypeCode: b.leaveType.code,
        year: b.year,
        allocatedDays: allocated,
        carriedForward: carried,
        adjustedDays: adjusted,
        usedDays: used,
        pendingDays: pending,
        availableDays: available,
      };
    });
  }
}
