import type { Prisma } from '../../../generated/prisma/client';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AttendanceAccessService } from './attendance-access.service';
import { QueryShiftsDto } from '../dto/query-shifts.dto';
import { parseDateOnly } from '../utils/attendance-calendar.util';
import { formatShiftDefinition, formatShiftAssignment } from '../utils/attendance-shift-projection.util';

@Injectable()
export class AttendanceShiftQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: AttendanceAccessService,
  ) {}

  /**
   * Retrieves all shift definitions with optional pagination and search filter.
   */
  async findAllShiftDefinitions(query: QueryShiftsDto = {}) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.ShiftDefinitionWhereInput = {};
    if (query.search) {
      where.OR = [
        { code: { contains: query.search } },
        { name: { contains: query.search } },
      ];
    }

    const [total, items] = await Promise.all([
      this.prisma.shiftDefinition.count({ where }),
      this.prisma.shiftDefinition.findMany({
        where,
        skip,
        take: limit,
        orderBy: { code: 'asc' },
      }),
    ]);

    const mapped = items.map((shift) => formatShiftDefinition(shift));

    return {
      items: mapped,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Retrieves a single shift definition by ID.
   */
  async findShiftDefinitionById(id: string) {
    const shift = await this.prisma.shiftDefinition.findUnique({
      where: { id },
    });

    if (!shift) {
      throw new NotFoundException(`Shift definition with ID "${id}" not found.`);
    }

    return formatShiftDefinition(shift);
  }

  /**
   * Retrieves all shift assignments for a target employee, enforcing data scope permissions.
   */
  async getEmployeeShiftAssignments(
    targetUserId: string,
    actorUserId: string,
    actorUserType: string,
  ) {
    await this.accessService.assertSupervisorAccess(
      targetUserId,
      actorUserId,
      actorUserType,
      'attendance.view',
    );

    const assignments = await this.prisma.employeeShiftAssignment.findMany({
      where: { userId: targetUserId },
      include: {
        shiftDefinition: true,
      },
      orderBy: { startDate: 'desc' },
    });

    return assignments.map((assignment) =>
      formatShiftAssignment(assignment),
    );
  }

  /**
   * Resolves the effective shift assignment and definition for an employee on a specific calendar date.
   * Matches where startDate <= targetDate AND (endDate IS NULL OR endDate >= targetDate).
   */
  async getEffectiveShiftForDate(userId: string, dateInput: string | Date) {
    const targetDate = parseDateOnly(dateInput);

    const assignment = await this.prisma.employeeShiftAssignment.findFirst({
      where: {
        userId,
        startDate: { lte: targetDate },
        OR: [{ endDate: null }, { endDate: { gte: targetDate } }],
      },
      include: {
        shiftDefinition: true,
      },
      orderBy: { startDate: 'desc' },
    });

    if (!assignment) {
      return null;
    }

    return formatShiftAssignment(assignment);
  }
}
