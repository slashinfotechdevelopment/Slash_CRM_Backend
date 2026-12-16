import { quoteSpreadsheetCsvCell } from '../../../common/utils/spreadsheet-csv.util';
import { Injectable } from '@nestjs/common';
import { LeadStatus, RecordStatus, type Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { LeadReadsService } from './lead-reads.service';
import { leadStatusTotals, leadStageTotals } from '../repositories/lead-pipeline-metrics.repository';

@Injectable()
export class LeadPipelineQueriesService {
  constructor(private readonly prisma: PrismaService, private readonly leadReadsService: LeadReadsService) {}

  /**
   * List active pipeline stages ordered by sequence
   */
  async getPipelineStages() {
    return this.prisma.pipelineStage.findMany({
      where: { status: RecordStatus.ACTIVE },
      orderBy: { order: 'asc' },
      include: {
        _count: {
          select: { leads: { where: { deletedAt: null } } },
        },
      },
    });
  }

  /**
   * Summary metrics for lead dashboard with data-scope isolation (Phase 7.4)
   */
  async getMetricsSummary(actorUserId: string, actorUserType: string) {
    const scopeWhere = await this.leadReadsService.buildLeadVisibilityWhere(actorUserId, actorUserType, 'leads.view');
    const baseWhere: Prisma.LeadWhereInput = { AND: [scopeWhere, { deletedAt: null }] };

    const [statuses, estimatedValueSum] = await leadStatusTotals(this.prisma, baseWhere);
    const counts = new Map(statuses.map(({ status, _count }) => [status, _count._all]));
    const totalActive = statuses.reduce((total, row) => total + row._count._all, 0);
    const unassignedCount = totalActive - statuses.reduce((total, row) => total + row._count.assignedToId, 0);
    const convertedCount = counts.get(LeadStatus.CONVERTED) ?? 0;

    const conversionRate = totalActive > 0 ? Number(((convertedCount / totalActive) * 100).toFixed(2)) : 0;

    return {
      totalActive,
      statusCounts: {
        new: counts.get(LeadStatus.NEW) ?? 0,
        contacted: counts.get(LeadStatus.CONTACTED) ?? 0,
        qualified: counts.get(LeadStatus.QUALIFIED) ?? 0,
        unqualified: counts.get(LeadStatus.UNQUALIFIED) ?? 0,
        converted: convertedCount,
        lost: counts.get(LeadStatus.LOST) ?? 0,
      },
      unassignedCount,
      totalPipelineValue: estimatedValueSum._sum.estimatedValue || 0,
      conversionRate,
    };
  }

  /**
   * Pipeline stage breakdown metrics with data-scope isolation (Phase 7.4)
   */
  async getPipelineMetrics(actorUserId: string, actorUserType: string) {
    const scopeWhere = await this.leadReadsService.buildLeadVisibilityWhere(actorUserId, actorUserType, 'leads.view');
    const stages = await this.prisma.pipelineStage.findMany({
      where: { status: RecordStatus.ACTIVE },
      orderBy: { order: 'asc' },
    });

    if (!stages.length) return [];
    const totals = await leadStageTotals(this.prisma, scopeWhere, stages.map(({ id }) => id));
    const totalsByStage = new Map(totals.map((row) => [row.pipelineStageId, row]));
    return stages.map((stage) => {
      const total = totalsByStage.get(stage.id);
      return {
        stageId: stage.id,
        stageCode: stage.code,
        stageName: stage.name,
        color: stage.color,
        leadCount: total?._count._all ?? 0,
        totalValue: total?._sum.estimatedValue ?? 0,
      };
    });
  }

  /**
   * Export Leads to CSV string with strict data-scope isolation (Phase 7.4)
   */
  async exportLeadsToCsv(actorUserId: string, actorUserType: string): Promise<string> {
    const scopeWhere = await this.leadReadsService.buildLeadVisibilityWhere(actorUserId, actorUserType, 'leads.export');
    const leads = await this.prisma.lead.findMany({
      where: { AND: [scopeWhere, { deletedAt: null }] },
      orderBy: { leadDate: 'desc' },
      include: {
        serviceOffering: { select: { type: true } },
        createdBy: { select: { name: true, userCode: true } },
        assignedTo: { select: { name: true, userCode: true } },
        department: { select: { name: true } },
      },
    });

    const headers = [
      'Lead Code',
      'Lead Date',
      'Lead Name',
      'Phone',
      'Alternate Phone',
      'Email',
      'Company Name',
      'Course',
      'Location',
      'Status',
      'Priority',
      'Feedback 1',
      'Feedback 2',
      'Feedback 3',
      'Source',
      'Assigned To',
      'Department',
      'Created By',
      'Business Type',
      'Service Category ID',
      'Service Offering ID',
      'Offering Plan ID',
    ];

    const escapeCsv = (value: unknown) =>
      value === null || value === undefined ? '' : quoteSpreadsheetCsvCell(String(value));

    const rows = leads.map((l) => [
      escapeCsv(l.leadCode),
      escapeCsv(l.leadDate.toISOString().split('T')[0]),
      escapeCsv(l.leadName),
      escapeCsv(l.phone),
      escapeCsv(l.alternatePhone),
      escapeCsv(l.email),
      escapeCsv(l.companyName),
      escapeCsv(l.interestedCourse),
      escapeCsv(l.location),
      escapeCsv(l.status),
      escapeCsv(l.priority),
      escapeCsv(l.feedback1),
      escapeCsv(l.feedback2),
      escapeCsv(l.feedback3),
      escapeCsv(l.source),
      escapeCsv(l.assignedTo?.name || 'Unassigned'),
      escapeCsv(l.department?.name || 'None'),
      escapeCsv(l.createdBy.name),
      escapeCsv(l.serviceOffering?.type),
      escapeCsv(l.serviceCategoryId),
      escapeCsv(l.serviceOfferingId),
      escapeCsv(l.offeringPlanId),
    ]);

    return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  }
}
