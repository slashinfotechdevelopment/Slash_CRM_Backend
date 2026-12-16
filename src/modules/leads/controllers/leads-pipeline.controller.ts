import { leadsPipelineRoutes } from '../routes/leads-pipeline.routes';
import type { AuthenticatedRequest } from '../../auth/types/auth-session.types';
import { Controller, Get, UseGuards, Req } from '@nestjs/common';
import { LeadPipelineQueriesService } from '../services/lead-pipeline-queries.service';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';

@Controller(leadsPipelineRoutes.prefix)
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class LeadsPipelineController {
  constructor(private readonly pipelineQueries: LeadPipelineQueriesService) {}

  @Get(leadsPipelineRoutes.getStagesPath)
  @RequirePermissions(leadsPipelineRoutes.getStagesPermission)
  async getStages() {
    const stages = await this.pipelineQueries.getPipelineStages();
    return {
      success: true,
      message: 'Pipeline stages retrieved successfully.',
      data: stages,
    };
  }

  @Get(leadsPipelineRoutes.getSummaryMetricsPath)
  @RequirePermissions(leadsPipelineRoutes.getSummaryMetricsPermission)
  async getSummaryMetrics(@Req() req: AuthenticatedRequest) {
    const summary = await this.pipelineQueries.getMetricsSummary(req.user.sub, req.user.userType);
    return {
      success: true,
      message: 'Lead metrics summary retrieved successfully.',
      data: summary,
    };
  }

  @Get(leadsPipelineRoutes.getPipelineMetricsPath)
  @RequirePermissions(leadsPipelineRoutes.getPipelineMetricsPermission)
  async getPipelineMetrics(@Req() req: AuthenticatedRequest) {
    const pipeline = await this.pipelineQueries.getPipelineMetrics(req.user.sub, req.user.userType);
    return {
      success: true,
      message: 'Pipeline metrics retrieved successfully.',
      data: pipeline,
    };
  }
}
