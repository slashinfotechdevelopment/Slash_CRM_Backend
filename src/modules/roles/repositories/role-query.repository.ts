import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { RoleQueryDto } from '../dto/role-query.dto';

@Injectable()
export class RoleQueryRepository {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Retrieves roles with pagination, search, and status filters.
   */
  async findAll(query: RoleQueryDto) {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? query.limit : 20;
    const skip = (page - 1) * limit;

    const where: any = {};

    if (!query.includeDeleted) {
      where.deletedAt = null;
    }

    if (query.status) {
      where.status = query.status;
    }

    if (query.search && query.search.trim().length > 0) {
      const term = query.search.trim();
      where.OR = [
        { code: { contains: term } },
        { name: { contains: term } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.role.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
        include: {
          _count: {
            select: { users: true, permissions: true },
          },
        },
      }),
      this.prisma.role.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Retrieves single role details including permissions and assigned user count.
   * Rejects soft-deleted roles with 404 unless includeDeleted is explicitly true.
   */
  async findOne(id: string, includeDeleted = false) {
    const role = await this.prisma.role.findUnique({
      where: { id },
      include: {
        permissions: {
          include: {
            permission: true,
          },
        },
        _count: {
          select: { users: true },
        },
      },
    });

    if (!role || (role.deletedAt && !includeDeleted)) {
      throw new NotFoundException(`Role with ID '${id}' not found.`);
    }

    return role;
  }
}
