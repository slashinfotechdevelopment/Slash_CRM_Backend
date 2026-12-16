import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { calculateConversionRate, getKolkataDateString, resolveAdminDateRange } from '../utils/admin-dashboard.util';
import { QueryDateRangeDto, QueryLeadTrendDto } from '../dto/admin-dashboard.dto';
import { LeadStatus, RecordStatus } from '../../../generated/prisma/client';

@Injectable()
export class AdminDashboardLeadsSummaryService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Retrieves overall lead metrics summary in date range.
   * - "new leads": createdAt in range.
   * - "converted leads": convertedAt in range.
   * - "conversion rate": (leads created in range that are converted) / (leads created in range).
   */
  async getLeadsSummary(query: QueryDateRangeDto) {
    const { from, to } = resolveAdminDateRange(query.from, query.to);

    const [
      newLeads,
      convertedLeads,
      lostLeads,
      createdAndConvertedCount,
      stages,
      statusGroups,
      unassignedNewLeadsCount,
    ] = await Promise.all([
      this.prisma.lead.count({
        where: { createdAt: { gte: from, lte: to }, deletedAt: null },
      }),
      this.prisma.lead.count({
        where: { convertedAt: { gte: from, lte: to }, deletedAt: null },
      }),
      this.prisma.lead.count({
        where: {
          status: LeadStatus.LOST,
          updatedAt: { gte: from, lte: to },
          deletedAt: null,
        },
      }),
      this.prisma.lead.count({
        where: {
          createdAt: { gte: from, lte: to },
          status: LeadStatus.CONVERTED,
          deletedAt: null,
        },
      }),
      this.prisma.pipelineStage.findMany({
        where: { status: RecordStatus.ACTIVE },
        orderBy: { order: 'asc' },
        select: {
          id: true,
          code: true,
          name: true,
          color: true,
          _count: {
            select: {
              leads: {
                where: { createdAt: { gte: from, lte: to }, deletedAt: null },
              },
            },
          },
        },
      }),
      this.prisma.lead.groupBy({
        by: ['status'],
        where: { createdAt: { gte: from, lte: to }, deletedAt: null },
        _count: { _all: true },
      }),
      this.prisma.lead.count({
        where: {
          pipelineStageId: null,
          createdAt: { gte: from, lte: to },
          deletedAt: null,
        },
      }),
    ]);

    const countByStage = stages.map((s, idx) => {
      const extra = (s.code === 'NEW' || idx === 0) ? unassignedNewLeadsCount : 0;
      return {
        stageId: s.id,
        stageCode: s.code,
        stageName: s.name,
        color: s.color,
        count: s._count.leads + extra,
      };
    });

    const countByStatus: Record<string, number> = {};
    for (const g of statusGroups) {
      countByStatus[g.status] = g._count._all;
    }

    const conversionRatePercentage = calculateConversionRate(
      createdAndConvertedCount,
      newLeads,
    );

    return {
      newLeads,
      convertedLeads,
      lostLeads,
      conversionRatePercentage,
      countByStage,
      countByStatus,
      dateRange: {
        from: from.toISOString(),
        to: to.toISOString(),
      },
    };
  }

  /**
   * Retrieves lead metrics aggregated per employee (leads assigned, converted, conversion rate %).
   */
  async getLeadsByEmployee(query: QueryDateRangeDto) {
    const { from, to } = resolveAdminDateRange(query.from, query.to);

    const [assignedGroups, convertedGroups, createdAndConvertedGroups] = await Promise.all([
      this.prisma.lead.groupBy({
        by: ['assignedToId'],
        where: {
          createdAt: { gte: from, lte: to },
          assignedToId: { not: null },
          deletedAt: null,
        },
        _count: { _all: true },
      }),
      this.prisma.lead.groupBy({
        by: ['assignedToId'],
        where: {
          convertedAt: { gte: from, lte: to },
          assignedToId: { not: null },
          deletedAt: null,
        },
        _count: { _all: true },
      }),
      this.prisma.lead.groupBy({
        by: ['assignedToId'],
        where: {
          createdAt: { gte: from, lte: to },
          status: LeadStatus.CONVERTED,
          assignedToId: { not: null },
          deletedAt: null,
        },
        _count: { _all: true },
      }),
    ]);

    const employeeIds = Array.from(
      new Set([
        ...assignedGroups.map((g) => g.assignedToId!),
        ...convertedGroups.map((g) => g.assignedToId!),
      ]),
    );

    const users = await this.prisma.user.findMany({
      where: { id: { in: employeeIds } },
      select: {
        id: true,
        name: true,
        email: true,
        userCode: true,
      },
    });
    const userMap = new Map(users.map((u) => [u.id, u]));

    const assignedMap = new Map(assignedGroups.map((g) => [g.assignedToId!, g._count._all]));
    const convertedMap = new Map(convertedGroups.map((g) => [g.assignedToId!, g._count._all]));
    const createdAndConvertedMap = new Map(
      createdAndConvertedGroups.map((g) => [g.assignedToId!, g._count._all]),
    );

    const items = employeeIds.map((id) => {
      const user = userMap.get(id);
      const leadsAssigned = assignedMap.get(id) || 0;
      const leadsConverted = convertedMap.get(id) || 0;
      const createdAndConverted = createdAndConvertedMap.get(id) || 0;
      const conversionRatePercentage = calculateConversionRate(createdAndConverted, leadsAssigned);

      return {
        employeeId: id,
        employeeName: user?.name || 'Unknown',
        employeeCode: user?.userCode || null,
        email: user?.email || null,
        leadsAssigned,
        leadsConverted,
        conversionRatePercentage,
      };
    });

    items.sort((a, b) => b.leadsConverted - a.leadsConverted);

    return {
      items,
      totalEmployees: items.length,
      dateRange: {
        from: from.toISOString(),
        to: to.toISOString(),
      },
    };
  }

  /**
   * Retrieves lead trend over time (new leads vs converted leads) grouped by day, week, or month.
   */
  async getLeadsTrend(query: QueryLeadTrendDto) {
    const { from, to } = resolveAdminDateRange(query.from, query.to);
    const interval = query.interval || 'day';

    const [newLeads, convertedLeads] = await Promise.all([
      this.prisma.lead.findMany({
        where: { createdAt: { gte: from, lte: to }, deletedAt: null },
        select: { createdAt: true },
      }),
      this.prisma.lead.findMany({
        where: { convertedAt: { gte: from, lte: to }, deletedAt: null },
        select: { convertedAt: true },
      }),
    ]);

    const formatPeriodKey = (date: Date): string => {
      const kolkataYmd = getKolkataDateString(date); // YYYY-MM-DD
      if (interval === 'month') {
        return kolkataYmd.slice(0, 7); // YYYY-MM
      }
      if (interval === 'week') {
        const d = new Date(date);
        const day = d.getUTCDay();
        const diff = d.getUTCDate() - day + (day === 0 ? -6 : 1); // Monday
        const monday = new Date(d.setUTCDate(diff));
        return getKolkataDateString(monday);
      }
      return kolkataYmd;
    };

    const buckets = new Map<string, { newLeads: number; convertedLeads: number }>();

    for (const lead of newLeads) {
      const key = formatPeriodKey(lead.createdAt);
      const b = buckets.get(key) || { newLeads: 0, convertedLeads: 0 };
      b.newLeads++;
      buckets.set(key, b);
    }

    for (const lead of convertedLeads) {
      if (!lead.convertedAt) continue;
      const key = formatPeriodKey(lead.convertedAt);
      const b = buckets.get(key) || { newLeads: 0, convertedLeads: 0 };
      b.convertedLeads++;
      buckets.set(key, b);
    }

    const periods = Array.from(buckets.keys()).sort();
    const trend = periods.map((period) => {
      const data = buckets.get(period)!;
      return {
        period,
        newLeads: data.newLeads,
        convertedLeads: data.convertedLeads,
      };
    });

    return {
      interval,
      trend,
      dateRange: {
        from: from.toISOString(),
        to: to.toISOString(),
      },
    };
  }
}
