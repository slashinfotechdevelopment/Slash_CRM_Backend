import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { calculateConversionRate, resolveAdminDateRange } from '../utils/admin-dashboard.util';
import { QueryDateRangeDto } from '../dto/admin-dashboard.dto';
import { LeadStatus } from '../../../generated/prisma/client';

@Injectable()
export class AdminDashboardLeadsBySourceService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Retrieves lead counts and conversion metrics grouped by lead source.
   */
  async getLeadsBySource(query: QueryDateRangeDto) {
    const { from, to } = resolveAdminDateRange(query.from, query.to);

    const [totalGroups, convertedGroups] = await Promise.all([
      this.prisma.lead.groupBy({
        by: ['source'],
        where: { createdAt: { gte: from, lte: to }, deletedAt: null },
        _count: { _all: true },
      }),
      this.prisma.lead.groupBy({
        by: ['source'],
        where: {
          createdAt: { gte: from, lte: to },
          status: LeadStatus.CONVERTED,
          deletedAt: null,
        },
        _count: { _all: true },
      }),
    ]);

    const convertedMap = new Map(convertedGroups.map((g) => [g.source, g._count._all]));

    const items = totalGroups.map((g) => {
      const count = g._count._all;
      const convertedCount = convertedMap.get(g.source) || 0;
      const conversionRatePercentage = calculateConversionRate(convertedCount, count);

      return {
        source: g.source,
        count,
        convertedCount,
        conversionRatePercentage,
      };
    });

    items.sort((a, b) => b.count - a.count);

    return {
      items,
      dateRange: {
        from: from.toISOString(),
        to: to.toISOString(),
      },
    };
  }
}
