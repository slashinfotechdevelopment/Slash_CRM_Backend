import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { choice, object } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { InsightAccessService, readGrants, requireInsight } from './insight-access.service';
import { filterKeys, insightPermissions, readInsightQuery } from '../types/insight-contract.types';
import { configuredPeriod } from '../utils/insight-period.util';
import { exportFormats, InsightsExportService, type ExportFormat } from './insights-export.service';
import type { QueryContext, ReportContext } from '../utils/insight-query.util';
import { LayoutService } from './layout.service';
import { reportAllowed, reportByKey, sourceReport } from '../constants/insight-report-catalog.constants';
import { filterOptions, validateFilters } from '../repositories/filter-options.repository';
import { NotificationMetricsRepository } from '../repositories/notification-metrics.repository';
import { reportRows } from '../repositories/report-rows.repository';
import { acceptsWidgetReport } from '../utils/insight-widget-drilldowns.util';
import { lookupQuery } from '../utils/insight-lookup.util';
import { TrainingProgressService } from '../../training/services/training-progress.service';
import { personalLeave, personalTraining } from '../repositories/personal-contributions.repository';
import { trainingWorkReport } from '../repositories/training-linked-report.repository';
import { eligibilityReport } from '../repositories/training-workload.repository';
import { ProjectsService } from '../../projects/services/projects.service';
import { salesStaffReport } from '../repositories/sales-staff-report.repository';
import { followupRows, salesOutcomes } from '../repositories/sales-record-reports.repository';
import { personalPerformanceReport } from '../repositories/personal-performance-report.repository';
import { workforceRoster } from '../repositories/workforce-availability.repository';
import { workforceRecords } from '../repositories/workforce-record-reports.repository';
import { supportRows } from '../repositories/support-report-rows.repository';
import { projectRiskReport, projectHoursReport } from '../repositories/project-risk-projections.repository';
import { projectRecords } from '../repositories/project-record-reports.repository';
import { ApprovalMetricsRepository } from '../repositories/approval-metrics.repository';
import { ProjectCostReportsRepository } from '../repositories/project-cost-reports.repository';
import { trainingStaffReport } from '../repositories/training-staff-report.repository';
import { trainingBatches, trainingRecords } from '../repositories/training-record-reports.repository';
import { trainingStipendReport } from '../repositories/training-stipend-report.repository';
import { FinanceReportsRepository } from '../repositories/finance-reports.repository';

const cap = (format: ExportFormat) => format === 'pdf' ? 300 : 5000;

@Injectable()
export class ReportsService {
  constructor(private readonly db: PrismaService, private readonly access: InsightAccessService, private readonly layouts: LayoutService,
    private readonly notifications: NotificationMetricsRepository, private readonly exports: InsightsExportService,
    private readonly finance: FinanceReportsRepository, private readonly cost: ProjectCostReportsRepository, private readonly approvals: ApprovalMetricsRepository, private readonly projects: ProjectsService, private readonly training: TrainingProgressService) {}

  read(actor: Actor, key: string, input: unknown, format?: ExportFormat) {
    const raw = object(input, ['period', 'from', 'to', 'widget', 'training', 'page', 'limit', ...filterKeys]);
    const { widget, ...parameters } = raw;
    const parsed = readInsightQuery(parameters, true);
    const action = format === undefined ? undefined : choice(format, exportFormats, 'export format');
    const report = reportByKey.get(key);
    return this.db.$transaction(async tx => {
      const grants = await readGrants(tx, actor);
      requireInsight(grants, insightPermissions.reports);
      if (!report || !reportAllowed(report, grants)) throw new ForbiddenException('This report is unavailable.');
      const period = await configuredPeriod(tx, parsed.query);
      const c: ReportContext = { tx, actor, access: this.access, grants, period, filters: parsed.filters,
        personal: false, training: parsed.training, skip: parsed.skip, size: parsed.size, exporting: false };
      let snapshot = Boolean(report.snapshot);
      if (widget !== undefined) {
        const layout = await this.layouts.layout(tx, actor, grants);
        const definition = layout.widgets.find(item => item.key === widget);
        const tab = key === 'courses' || key === 'internships' ? key : parsed.training;
        if (!definition?.visible || !acceptsWidgetReport(definition, key, tab) &&
          !(definition.source === 'trainingFinance' && [sourceReport.trainingFinance, 'internships'].includes(key)))
          throw new ForbiddenException('This widget report is unavailable.');
        if (definition.source === 'support' && definition.measure === 'clients')
          requireInsight(grants, 'clients.view');
        c.personal = definition.section === 'my-work';
        c.measure = definition.measure;
        c.section = definition.section;
        snapshot = definition.mode === 'snapshot' && key !== 'management-exceptions';
      }
      c.activity = !snapshot;
      await validateFilters(c, key, report.filters);
      const run = this.reportQuery(key);

      if (action) {
        requireInsight(grants, insightPermissions.export);
        if (report.exportPermission) requireInsight(grants, report.exportPermission);
        const result = await run({ ...c, skip: 0, size: cap(action) + 1, exporting: true });
        if (result.total > cap(action)) throw new BadRequestException('Narrow the export to ' + cap(action) + ' rows or fewer.');
        if (report.exportPermission && result.total !== (await run({ ...c, skip: 0, size: 1 })).total)
          throw new ForbiddenException('Export permission must cover all matching report rows.');
        const organization = action === 'pdf' ? await tx.organizationProfile.findUnique({ where: { id: 1 },
          select: { displayName: true, legalName: true } }) : null;
        return { ...result, export: action, organization };
      }
      const result = await run(c);
      return { ...result, page: parsed.page, size: c.size, period: period.labels, snapshot };
    }, { isolationLevel: 'RepeatableRead', timeout: 25000 }).then(async result =>
      'export' in result && result.export ? this.exports.file(key, report!.label, result, result.export, result.organization) : result);
  }

  options(actor: Actor, key: string, rawFilter: string, input: unknown) {
    const lookup = lookupQuery(input);
    return this.db.$transaction(async tx => {
      const grants = await readGrants(tx, actor);
      requireInsight(grants, insightPermissions.reports);
      const report = reportByKey.get(key);
      if (!report || !reportAllowed(report, grants)) throw new ForbiddenException('This report is unavailable.');
      const filter = choice(rawFilter, report.filters, 'report filter');
      const c: QueryContext = { tx, actor, access: this.access, grants, period: await configuredPeriod(tx, lookup.query),
        filters: {}, personal: false, training: lookup.query.training === 'courses' || lookup.query.training === 'internships' ? lookup.query.training : undefined };
      const result = await filterOptions(c, key, filter, undefined, lookup.window);
      if (lookup.selected && !result.some(item => item.id === lookup.selected))
        result.push(...await filterOptions(c, key, filter, lookup.selected));
      return result;
    });
  }

  private reportQuery(key: string) {
    if (key === 'notifications') return (c: ReportContext) => this.notifications.report(c);
    if (key.startsWith('payment-')) return (c: ReportContext) => this.finance.read(key, c);
    if (key === 'my-leave-records') return personalLeave;
    if (key === 'my-training-records') return personalTraining;
    if (key === 'training-work') return trainingWorkReport;
    if (key === 'personal-performance') return personalPerformanceReport;
    if (key === 'workforce-roster') return workforceRoster;
    if (key === 'attendance-corrections' || key === 'leave-balances') return (c: ReportContext) => workforceRecords(c, key);
    if (key === 'sales-staff-leads' || key === 'sales-staff-quotes') return (c: ReportContext) => salesStaffReport(c, key);
    if (key === 'sales-followups') return followupRows;
    if (key === 'sales-outcomes') return salesOutcomes;
    if (key === 'support-age' || key === 'support-work')
      return (c: ReportContext) => supportRows({ ...c, measure: key === 'support-age' ? 'age' : 'links' });
    if (key === 'project-risks') return projectRiskReport;
    if (key === 'project-hours') return projectHoursReport;
    if (key === 'project-records') return (c: ReportContext) => projectRecords(c, this.projects);
    if (key === 'project-costs' || key === 'project-profitability')
      return (c: ReportContext) => this.cost.report(c, key === 'project-profitability');
    if (key === 'management-exceptions') return (c: ReportContext) => this.approvals.exceptions(c);
    if (key === 'eligible-approvals') return (c: ReportContext) => this.approvals.report(c);
    if (key === 'training-eligibility') return (c: ReportContext) => eligibilityReport(c, this.training);
    if (key === 'training-staff') return trainingStaffReport;
    if (key === 'training-stipends') return trainingStipendReport;
    if (key === 'training-batches') return trainingBatches;
    if (key === 'training-activity') return trainingRecords;
    if (key === 'training-course-fees' || key === 'training-internship-fees')
      return (c: ReportContext) => trainingRecords({ ...c, measure: key === 'training-course-fees' ? 'course' : 'internship' });
    return reportRows[key];
  }
}
