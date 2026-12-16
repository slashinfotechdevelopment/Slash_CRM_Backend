import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { QueryDepartmentsDto } from '../dto/query-departments.dto';
import { Prisma, RecordStatus } from '../../../generated/prisma/client';
import { formatDepartmentItem, formatDepartmentDetail } from '../utils/department-projection.util';

@Injectable()
export class DepartmentQueryService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Retrieves active departments with search, hierarchy, user count, and optional pagination.
   */
  async getDepartments(query: QueryDepartmentsDto) {
    const where: Prisma.DepartmentWhereInput = {
      deletedAt: null,
    };

    if (query.status) {
      where.status = query.status;
    } else {
      where.status = RecordStatus.ACTIVE;
    }

    if (query.search && query.search.trim().length > 0) {
      const keyword = query.search.trim();
      where.OR = [
        { name: { contains: keyword } },
        { code: { contains: keyword } },
        { description: { contains: keyword } },
      ];
    }

    const includeChildren = query.includeChildren ?? true;
    const includeConfig = {
      parent: {
        select: { id: true, code: true, name: true },
      },
      children: includeChildren
        ? {
            where: { deletedAt: null, status: RecordStatus.ACTIVE },
            select: { id: true, code: true, name: true, status: true },
          }
        : false,
      _count: {
        select: {
          users: true,
          children: true,
        },
      },
    };

    // If 'all' is requested or pagination is not specified, return full active list for frontend dropdowns
    const isAll = query.all === true || (query.page === undefined && query.limit === undefined);

    if (isAll) {
      const departments = await this.prisma.department.findMany({
        where,
        orderBy: [{ name: 'asc' }],
        include: includeConfig,
      });

      const formatted = departments.map((d) => formatDepartmentItem(d));
      return {
        items: formatted,
        total: formatted.length,
      };
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 50));
    const skip = (page - 1) * limit;

    const [total, departments] = await Promise.all([
      this.prisma.department.count({ where }),
      this.prisma.department.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ name: 'asc' }],
        include: includeConfig,
      }),
    ]);

    const formatted = departments.map((d) => formatDepartmentItem(d));

    return {
      items: formatted,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Retrieves single department details by ID.
   */
  async getDepartmentById(id: string) {
    const department = await this.prisma.department.findFirst({
      where: {
        id,
        deletedAt: null,
      },
      include: {
        parent: {
          select: { id: true, code: true, name: true },
        },
        children: {
          where: { deletedAt: null },
          select: { id: true, code: true, name: true, status: true },
        },
        users: {
          select: {
            isPrimary: true,
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                userCode: true,
                status: true,
                employeeProfile: {
                  select: { designation: true },
                },
              },
            },
          },
        },
        _count: {
          select: {
            users: true,
            children: true,
            tasks: true,
            leads: true,
          },
        },
      },
    });

    if (!department) {
      throw new NotFoundException(
        'The requested department could not be found or has been deactivated.',
      );
    }

    return formatDepartmentDetail(department);
  }
}
