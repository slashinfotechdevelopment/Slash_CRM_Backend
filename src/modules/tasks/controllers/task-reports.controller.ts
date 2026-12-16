import type { JwtPayload } from '../../auth/types/auth-session.types';
import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions, RequireAnyPermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { TaskPersonalDashboardService } from '../services/task-personal-dashboard.service';
import { TaskTeamDashboardService } from '../services/task-team-dashboard.service';
import { TaskOrganizationDashboardService } from '../services/task-organization-dashboard.service';
import { TaskOutcomeReportService } from '../services/task-outcome-report.service';
import { TaskWorkingHoursService } from '../services/task-working-hours.service';
import { TaskPerformanceReportService } from '../services/task-performance-report.service';
import { QueryTaskDashboardDto } from '../dto/query-task-dashboard.dto';
import { QueryTaskSummaryReportDto } from '../dto/query-task-summary-report.dto';
import { QueryWorkingHoursReportDto } from '../dto/query-working-hours-report.dto';
import { QueryEmployeePerformanceReportDto } from '../dto/query-employee-performance-report.dto';
import { QueryOverdueTasksReportDto } from '../dto/query-overdue-tasks-report.dto';
import { QueryReviewSummaryReportDto } from '../dto/query-review-summary-report.dto';
import { taskRoutePaths, taskRoutePermissions } from '../routes/tasks.routes';

@ApiTags('Employee Task Management')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(taskRoutePaths.base)
export class TaskReportsController {
  constructor(
    private readonly taskPersonalDashboardService: TaskPersonalDashboardService,
    private readonly taskTeamDashboardService: TaskTeamDashboardService,
    private readonly taskOrganizationDashboardService: TaskOrganizationDashboardService,
    private readonly taskOutcomeReportService: TaskOutcomeReportService,
    private readonly taskWorkingHoursService: TaskWorkingHoursService,
    private readonly taskPerformanceReportService: TaskPerformanceReportService,
  ) {}

  // ===========================================================================
  // PHASE 6.3.5: DASHBOARD & REPORTING APIS
  // ===========================================================================
  @Get(taskRoutePaths.getEmployeeDashboard)
  @RequireAnyPermissions(taskRoutePermissions.dashboardView, taskRoutePermissions.viewOwn)
  @ApiOperation({
    summary: 'Get employee personal task dashboard',
    description:
      'Retrieves personal status breakdowns across all 7 statuses, deadline counts (overdue, due today, upcoming in Asia/Kolkata), active timer status, today’s working/paused durations, and recent activity.',
  })
  @ApiResponse({ status: 200, description: 'Personal dashboard data returned.' })
  @ApiResponse({ status: 403, description: 'Client users forbidden.' })
  async getEmployeeDashboard(
    @Query() query: QueryTaskDashboardDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskPersonalDashboardService.getEmployeeDashboard(actor.sub, actor.userType, query);
  }

  @Get(taskRoutePaths.getTeamDashboard)
  @RequireAnyPermissions(taskRoutePermissions.reportsView, taskRoutePermissions.view)
  @ApiOperation({
    summary: 'Get manager/department task dashboard',
    description:
      'Aggregates team tasks by status, priority, and deadlines within authorized departments or subordinate hierarchy. Includes live active timer roster.',
  })
  @ApiResponse({ status: 200, description: 'Team dashboard data returned.' })
  @ApiResponse({ status: 403, description: 'Requires departmental or administrative scope.' })
  async getTeamDashboard(
    @Query() query: QueryTaskDashboardDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskTeamDashboardService.getTeamDashboard(actor.sub, actor.userType, query);
  }

  @Get(taskRoutePaths.getOrganizationDashboard)
  @RequirePermissions(taskRoutePermissions.reportsView)
  @ApiOperation({
    summary: 'Get organization-wide task dashboard',
    description:
      'Provides high-level organizational task metrics, department-wise distribution, overdue SLA tracking, and 30-day completion trends. Restricted to Admins.',
  })
  @ApiResponse({ status: 200, description: 'Organization dashboard data returned.' })
  @ApiResponse({ status: 403, description: 'Requires administrative privileges.' })
  async getOrganizationDashboard(
    @Query() query: QueryTaskDashboardDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskOrganizationDashboardService.getOrganizationDashboard(actor.sub, actor.userType, query);
  }

  @Get(taskRoutePaths.getTaskSummaryReport)
  @RequireAnyPermissions(taskRoutePermissions.reportsView, taskRoutePermissions.view)
  @ApiOperation({
    summary: 'Get task volume & status summary report',
    description:
      'Generates task count summaries grouped by status and priority with completion percentage (excluding cancelled tasks from denominator). Supports historical completion tracking via status transition logs.',
  })
  @ApiResponse({ status: 200, description: 'Summary report returned.' })
  async getTaskSummaryReport(
    @Query() query: QueryTaskSummaryReportDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskOutcomeReportService.getTaskSummaryReport(actor.sub, actor.userType, query);
  }

  @Get(taskRoutePaths.getWorkingHoursReport)
  @RequireAnyPermissions(taskRoutePermissions.timeView, taskRoutePermissions.timeViewSummary, taskRoutePermissions.reportsView)
  @ApiOperation({
    summary: 'Get employee working hours and pauses report',
    description:
      'Detailed report grouped by employee and date. Excludes pause durations, splits intervals at Asia/Kolkata midnight boundaries (18:30 UTC), and provides task-wise breakdowns.',
  })
  @ApiResponse({ status: 200, description: 'Working hours report returned.' })
  @ApiResponse({ status: 403, description: 'Cannot view unauthorized employee hours.' })
  async getWorkingHoursReport(
    @Query() query: QueryWorkingHoursReportDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskWorkingHoursService.getWorkingHoursReport(actor.sub, actor.userType, query);
  }

  @Get(taskRoutePaths.getEmployeePerformanceReport)
  @RequireAnyPermissions(taskRoutePermissions.reportsView, taskRoutePermissions.view)
  @ApiOperation({
    summary: 'Get employee task performance report',
    description:
      'Factual throughput report per employee: assigned, completed, pending, overdue counts, completion percentage, and total tracked hours. Zero subjective rankings.',
  })
  @ApiResponse({ status: 200, description: 'Performance report returned.' })
  @ApiResponse({ status: 403, description: 'Requires departmental or administrative scope.' })
  async getEmployeePerformanceReport(
    @Query() query: QueryEmployeePerformanceReportDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskPerformanceReportService.getEmployeePerformanceReport(actor.sub, actor.userType, query);
  }

  @Get(taskRoutePaths.getOverdueTasksReport)
  @RequireAnyPermissions(taskRoutePermissions.reportsView, taskRoutePermissions.view)
  @ApiOperation({
    summary: 'Get active overdue tasks report',
    description:
      'Paginated list of active overdue tasks (excluding completed and cancelled), calculating exact days overdue past Asia/Kolkata calendar due dates.',
  })
  @ApiResponse({ status: 200, description: 'Overdue tasks report returned.' })
  async getOverdueTasksReport(
    @Query() query: QueryOverdueTasksReportDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskPerformanceReportService.getOverdueTasksReport(actor.sub, actor.userType, query);
  }

  @Get(taskRoutePaths.getReviewSummaryReport)
  @RequireAnyPermissions(taskRoutePermissions.reportsView, taskRoutePermissions.review, taskRoutePermissions.approve)
  @ApiOperation({
    summary: 'Get task review summary & turnaround report',
    description:
      'Summarizes review outcomes (pending, approved, changes requested, rejected), reviewer pending counts, and average review turnaround duration.',
  })
  @ApiResponse({ status: 200, description: 'Review summary report returned.' })
  @ApiResponse({ status: 403, description: 'Requires departmental or administrative scope.' })
  async getReviewSummaryReport(
    @Query() query: QueryReviewSummaryReportDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskOutcomeReportService.getReviewSummaryReport(actor.sub, actor.userType, query);
  }
}
