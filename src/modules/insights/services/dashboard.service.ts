import { BadRequestException, ForbiddenException, HttpException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { TrainingProgressService } from '../../training/services/training-progress.service';
import { ProjectsService } from '../../projects/services/projects.service';
import { choice } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { InsightAccessService, readGrants, type Grants } from './insight-access.service';
import { filterKeys, insightPermissions, readInsightQuery, sectionKeys, type FilterKey, type Filters, type Metric, type Section, type WidgetDefinition } from '../types/insight-contract.types';
import { configuredPeriod } from '../utils/insight-period.util';
import type { QueryContext, SourceQuery } from '../utils/insight-query.util';
import { ApprovalMetricsRepository } from '../repositories/approval-metrics.repository';
import { LayoutService } from './layout.service';
import { reportAllowed, reportByKey, reports, sourceReport } from '../constants/insight-report-catalog.constants';
import { filterOptions } from '../repositories/filter-options.repository';
import { lookupQuery } from '../utils/insight-lookup.util';
import { dashboardFilterKeys, dashboardWidgets, unavailableDashboardFilter, unsupportedDashboardFilter, unusedFilterNote } from '../utils/dashboard-filters.util';
import { acceptsWidgetReport, widgetReport } from '../utils/insight-widget-drilldowns.util';
import { projectMetrics, taskMetrics, workMetrics } from '../repositories/execution-metrics.repository';
import { FinanceMetricsRepository, trainingFinance } from '../repositories/finance-metrics.repository';
import { NotificationMetricsRepository, notificationSettings } from '../repositories/notification-metrics.repository';
import { quickActions, upcoming } from '../repositories/personal-metrics.repository';
import { dashboardSalesScope } from '../repositories/sales-scope.repository';
import { clientMetrics, dealMetrics, leadMetrics, quoteMetrics } from '../repositories/sales-metrics.repository';
import { SupportMetricsRepository } from '../repositories/support-metrics.repository';
import { trainingMetrics } from '../repositories/training-metrics.repository';
import { attendanceMetrics, employeeMetrics, leaveBalanceMetrics, leaveMetrics } from '../repositories/workforce-metrics.repository';

const defaultSources: Record<string, SourceQuery> = {
  leads: leadMetrics, deals: dealMetrics, clients: clientMetrics, quotes: quoteMetrics,
  tasks: taskMetrics, work: workMetrics, trainingFinance,
  employees: employeeMetrics, attendance: attendanceMetrics, leave: leaveMetrics, leaveBalances: leaveBalanceMetrics,
  notificationConfig: notificationSettings, actions: quickActions, schedule: upcoming,
};
function reportKey(widget: WidgetDefinition, training?: QueryContext['training']) {
  if (widget.source === 'trainingFinance') return widgetReport(widget, training);
  if (widget.source === 'training' && (training === 'internships' || widget.measure === 'internship'))
    return 'internships';
  return sourceReport[widget.source];
}
const filterSubset = (filters: Filters, keys: FilterKey[]) =>
  Object.fromEntries(Object.entries(filters).filter(([key]) => keys.includes(key as FilterKey)));

@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);
  private readonly queries: Record<string, SourceQuery>;

  constructor(private readonly db: PrismaService, private readonly access: InsightAccessService, private readonly layouts: LayoutService,
    finance: FinanceMetricsRepository, support: SupportMetricsRepository, notification: NotificationMetricsRepository, approvals: ApprovalMetricsRepository, projects: ProjectsService, training: TrainingProgressService) {
    this.queries = { ...defaultSources, projects: c => projectMetrics(c, projects),
      training: c => trainingMetrics(c, training), approvals: c => approvals.run(c), billing: c => finance.billing(c), payments: c => finance.payment(c),
      costs: c => finance.costing(c), support: c => support.run(c),
      notifications: c => notification.history(c), inbox: c => notification.personal(c) };
  }

  section(actor: Actor, raw: string, input: unknown) {
    const section = choice(raw, sectionKeys, 'dashboard section');
    const query = readInsightQuery(input);
    return this.db.$transaction(async tx => {
      const grants = await readGrants(tx, actor);
      const layout = await this.layouts.layout(tx, actor, grants);
      if (!layout.sections.includes(section)) throw new ForbiddenException('This dashboard section is unavailable.');
      const period = await configuredPeriod(tx, query.query);
      const training = section === 'training' ? query.training : undefined;
      const visible = dashboardWidgets(layout.widgets, section, training);
      const c: QueryContext = { tx, actor, access: this.access, grants, period, filters: query.filters,
        personal: section === 'my-work', salesScope: dashboardSalesScope(this.access, tx, actor),
        agingCache: section === 'management' ? new Map() : undefined,
        training };
      const availableReports = this.sectionReports(visible, section, grants, c.training);
      // Validation uses the same unmodified filters and snapshot at both call sites.
      const validated = new Map<string, ReturnType<typeof filterOptions>>();
      const optionsFor = (report: string, key: FilterKey, id: string) => {
        const cacheKey = JSON.stringify([report, key, id]);
        let options = validated.get(cacheKey);
        if (!options) {
          options = filterOptions(c, report, key, id);
          validated.set(cacheKey, options);
        }
        return options;
      };
      for (const [rawKey, id] of Object.entries(query.filters)) {
        const key = rawKey as FilterKey;
        const eligible = availableReports.filter(report => report.filters.includes(key));
        if (!eligible.length) throw unsupportedDashboardFilter(key, section);
        let found = false;
        for (const report of eligible) {
          if ((await optionsFor(report.key, key, id)).length) { found = true; break; }
        }
        if (!found) throw unavailableDashboardFilter(key);
      }
      if (query.filters.employee && query.filters.department && !await tx.userDepartment.findUnique({
        where: { userId_departmentId: { userId: query.filters.employee, departmentId: query.filters.department } },
        select: { userId: true },
      })) throw new BadRequestException('The selected employee is not in that department. Choose a different employee or department.');
      const results: { key: string; metric?: Metric; error?: string; drillDown?: string }[] = [];
      for (const source of new Set(visible.map(widget => widget.source))) {
        const widgets = visible.filter(widget => widget.source === source);
        const report = reportByKey.get(reportKey(widgets[0], c.training)!);
        const financial = source === 'trainingFinance' ? widgets.flatMap(widget => {
          const item = reportByKey.get(reportKey(widget, c.training)!);
          return item && reportAllowed(item, grants) ? [item] : [];
        }) : [];
        const supported = dashboardFilterKeys(section, report?.key ?? '',
          financial.length ? [...new Set(financial.flatMap(item => item.filters))] : report?.filters ?? []);
        const filters = filterSubset(c.filters, supported);
        try {
          let empty = false;
          if (report && Object.keys(filters).length) {
            const compatible = financial.length ? financial : !c.training && source === 'training' ?
              availableReports.filter(item => ['courses', 'internships'].includes(item.key)) : [report];
            const staff = source === 'deals' && widgets.some(widget => ['employee', 'department'].includes(widget.measure))
              ? reports.filter(item => ['sales-staff-leads', 'sales-staff-quotes'].includes(item.key) && reportAllowed(item, grants)) : [];
            for (const [key, id] of Object.entries(filters)) {
              const matches = [...compatible, ...staff].filter(item => item.filters.includes(key as FilterKey));
              const options = await Promise.all(matches.map(item => optionsFor(item.key, key as FilterKey, id)));
              if (!options.some(values => values.length)) {
                if (key === 'status' && availableReports.filter(item => item.filters.includes('status')).length > 1) delete filters.status;
                else { empty = true; break; }
              }
            }
          }
          const metrics = empty ? Object.fromEntries(widgets.map(widget => [widget.measure, { points: [] } as Metric]))
            : await this.queries[source]({ ...c, filters, widgets });
          const note = unusedFilterNote(c.filters, filters);
          for (const widget of widgets) {
            const metric = metrics[widget.measure];
            const drillDown = metric && (metric.points.length || metric.links?.length) ? this.drillDown(widget, c, filters) : undefined;
            if (metric) results.push({ key: widget.key, metric: { ...metric,
              points: metric.points.map(point => {
                const { filter, range, report, ...details } = point;
                if ((!filter && !range && !report) || (!drillDown && !report) || point.value == null) return details;
                const target = this.drillDown(widget, c, { ...filters, ...filter }, range, report);
                return { ...details, drillDown: target };
              }),
              note: note ? [metric.note, note].filter(Boolean).join(' ') : metric.note },
              drillDown });
            else results.push({ key: widget.key, error: 'This metric is temporarily unavailable.', drillDown });
          }
        } catch (error) {
          if (!(error instanceof ForbiddenException || error instanceof BadRequestException))
            this.logger.warn('Dashboard source unavailable: ' + source);
          const temporary = error instanceof HttpException && [429, 502, 503, 504].includes(error.getStatus());
          const message = error instanceof ForbiddenException ? 'You do not have access to this metric.'
            : error instanceof BadRequestException ? 'These filters could not be applied to this metric.'
              : temporary ? 'This metric is temporarily unavailable.' : 'This metric could not be loaded.';
          for (const widget of widgets) results.push({ key: widget.key, error: message });
        }
      }
      return { items: results, period: period.labels, timezone: period.timezone };
    }, { isolationLevel: 'RepeatableRead', maxWait: 5000, timeout: 25000 });
  }

  lookups(actor: Actor, raw: string, input: unknown) {
    const section = choice(raw, sectionKeys, 'dashboard section');
    const lookup = lookupQuery(input, true);
    const filter = lookup.filter === undefined ? undefined : choice(lookup.filter, filterKeys, 'dashboard filter');
    const query = readInsightQuery(lookup.query);
    return this.db.$transaction(async tx => {
      const grants = await readGrants(tx, actor);
      const layout = await this.layouts.layout(tx, actor, grants);
      if (!layout.sections.includes(section)) throw new ForbiddenException('This dashboard section is unavailable.');
      const period = await configuredPeriod(tx, query.query);
      const training = section === 'training' ? query.training : undefined;
      const reportList = this.sectionReports(dashboardWidgets(layout.widgets, section, training), section, grants, training);
      const c: QueryContext = { tx, actor, access: this.access, grants, period, personal: section === 'my-work',
        filters: {}, training };
      const department = query.filters.department;
      if (department) {
        if (filter !== 'employee') throw new BadRequestException('Choose a department only when looking up employees.');
        let allowed = false;
        for (const report of reportList.filter(item => item.filters.includes('department'))) {
          if ((await filterOptions(c, report.key, 'department', department)).length) { allowed = true; break; }
        }
        if (!allowed) throw unavailableDashboardFilter('department');
      }
      const window = { ...lookup.window, employeeDepartment: department };
      const options: Record<string, { id: string; name: string }[]> = {};
      for (const key of filter ? [filter] : filterKeys) {
        const applicable = reportList.filter(report => report.filters.includes(key));
        const values = new Map<string, string>();
        for (const report of applicable) {
          try {
            for (const item of await filterOptions(c, report.key, key, undefined, window)) values.set(item.id, item.name);
          } catch (error) {
            if (!(error instanceof ForbiddenException)) throw error;
          }
        }
        const items = [...values].sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]))
          .slice(0, lookup.window.take).map(([id, name]) => ({ id, name }));
        if (lookup.selected && !items.some(item => item.id === lookup.selected)) {
          for (const report of applicable) {
            const [selected] = await filterOptions(c, report.key, key, lookup.selected, window);
            if (selected) { items.push(selected); break; }
          }
        }
        if (items.length || filter) options[key] = items;
      }
      return options;
    }, { timeout: 12000 });
  }

  private sectionReports(widgets: WidgetDefinition[], section: Section, grants: Grants, training?: QueryContext['training']) {
    const keys = new Set(widgets.map(widget => reportKey(widget, training)));
    if (!training && widgets.some(widget => ['training', 'trainingFinance'].includes(widget.source))) {
      keys.add('courses');
      keys.add('internships');
    }
    return reports.filter(report => keys.has(report.key) && reportAllowed(report, grants)).map(report =>
      ({ ...report, filters: dashboardFilterKeys(section, report.key, report.filters) }));
  }

  private drillDown(widget: WidgetDefinition, c: QueryContext, filters: Filters,
    range?: { from: string; to: string }, projection?: string) {
    if (projection && !acceptsWidgetReport(widget, projection, c.training)) return undefined;
    const key = projection ?? widgetReport(widget, c.training);
    const report = key ? reportByKey.get(key) : undefined;
    if (!report || !reportAllowed(report, c.grants) || !c.grants.can(insightPermissions.reports)) return undefined;
    if (widget.source === 'support' && widget.measure === 'clients' && !c.grants.can('clients.view')) return undefined;
    const matching = filterSubset(filters, report.filters);
    if (!projection && Object.keys(filters).some(key => !(key in matching))) return undefined;
    const query = new URLSearchParams({ report: report.key, ...matching });
    if (widget.mode === 'activity' || range || ['payment-cheques', 'training-staff', 'training-work', 'management-exceptions'].includes(report.key)) {
      query.set('period', 'custom');
      query.set('from', range?.from ?? c.period.labels.from);
      query.set('to', range?.to ?? c.period.labels.to);
    }
    if (c.training && report.key.startsWith('training-')) query.set('training', c.training);
    query.set('widget', widget.key);
    return '/reports?' + query.toString();
  }
}
