import { Throttle } from '@nestjs/throttler';
import { dashboardSectionThrottle, insightsRoutes } from '../routes/insights.routes';
import { Body, Controller, Get, Header, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import type { Actor } from '../../settings/services/settings-store.service';
import { DashboardService } from '../services/dashboard.service';
import type { ExportFormat } from '../services/insights-export.service';
import { LayoutService } from '../services/layout.service';
import type { TargetType } from '../utils/insight-layout-resolution.util';
import { ReportsService } from '../services/reports.service';

@Controller(insightsRoutes.prefix)
@UseGuards(JwtAuthGuard)
export class InsightsController {
  constructor(private readonly layouts: LayoutService, private readonly dashboard: DashboardService,
    private readonly reports: ReportsService) {}

  @Header('Cache-Control', 'private, no-store')
  @Get()
  overview(@CurrentUser() actor: Actor) { return this.layouts.overview(actor); }

  @Header('Cache-Control', 'private, no-store')
  @Throttle(dashboardSectionThrottle)
  @Get(insightsRoutes.sectionPath)
  section(@CurrentUser() actor: Actor, @Param('section') section: string, @Query() input: unknown) {
    return this.dashboard.section(actor, section, input);
  }

  @Header('Cache-Control', 'private, no-store')
  @Get(insightsRoutes.dashboardOptionsPath)
  dashboardOptions(@CurrentUser() actor: Actor, @Param('section') section: string, @Query() input: unknown) {
    return this.dashboard.lookups(actor, section, input);
  }

  @Header('Cache-Control', 'private, no-store')
  @Put(insightsRoutes.preferencesPath)
  preferences(@CurrentUser() actor: Actor, @Body() body: unknown) { return this.layouts.preferences(actor, body); }

  @Header('Cache-Control', 'private, no-store')
  @Post(insightsRoutes.resetPreferencesPath)
  resetPreferences(@CurrentUser() actor: Actor, @Body() body: unknown) { return this.layouts.preferences(actor, body, true); }

  @Header('Cache-Control', 'private, no-store')
  @Get(insightsRoutes.targetsPath)
  targets(@CurrentUser() actor: Actor, @Param('type') type: TargetType, @Query() query: unknown) {
    return this.layouts.targets(actor, type, query);
  }

  @Header('Cache-Control', 'private, no-store')
  @Get(insightsRoutes.configurationPath)
  configuration(@CurrentUser() actor: Actor, @Param('type') type: TargetType, @Param('id') id: string) {
    return this.layouts.configuration(actor, type, id);
  }

  @Header('Cache-Control', 'private, no-store')
  @Put(insightsRoutes.savePath)
  save(@CurrentUser() actor: Actor, @Param('type') type: TargetType, @Param('id') id: string, @Body() body: unknown) {
    return this.layouts.save(actor, type, id, body);
  }

  @Header('Cache-Control', 'private, no-store')
  @Post(insightsRoutes.resetPath)
  reset(@CurrentUser() actor: Actor, @Param('type') type: TargetType, @Param('id') id: string, @Body() body: unknown) {
    return this.layouts.save(actor, type, id, body, true);
  }

  @Header('Cache-Control', 'private, no-store')
  @Post(insightsRoutes.previewPath)
  preview(@CurrentUser() actor: Actor, @Param('employee') employee: string, @Body() body: unknown) {
    return this.layouts.preview(actor, employee, body);
  }

  @Header('Cache-Control', 'private, no-store')
  @Get(insightsRoutes.readPath)
  read(@CurrentUser() actor: Actor, @Param('key') key: string, @Query() input: unknown) {
    return this.reports.read(actor, key, input);
  }

  @Header('Cache-Control', 'private, no-store')
  @Get(insightsRoutes.reportOptionsPath)
  reportOptions(@CurrentUser() actor: Actor, @Param('key') key: string, @Param('filter') filter: string, @Query() query: unknown) {
    return this.reports.options(actor, key, filter, query);
  }

  @Header('Cache-Control', 'private, no-store')
  @Get(insightsRoutes.exportPath)
  export(@CurrentUser() actor: Actor, @Param('key') key: string, @Param('format') format: ExportFormat, @Query() input: unknown) {
    return this.reports.read(actor, key, input, format);
  }
}
