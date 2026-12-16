import { leadsImportExportRoutes } from '../routes/leads-import-export.routes';
import type { AuthenticatedRequest } from '../../auth/types/auth-session.types';
import {
  Controller,
  Get,
  Post,
  Body,
  Res,
  UseGuards,
  Req,
} from '@nestjs/common';
import type { Response } from 'express';
import { LeadSourcesService } from '../services/lead-sources.service';
import { LeadPipelineQueriesService } from '../services/lead-pipeline-queries.service';
import { ImportLeadsDto } from '../dto/lead.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';

@Controller(leadsImportExportRoutes.prefix)
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class LeadsImportExportController {
  constructor(
    private readonly sourcesService: LeadSourcesService,
    private readonly pipelineQueries: LeadPipelineQueriesService,
  ) {}

  @Post(leadsImportExportRoutes.importLeadsPath)
  @RequirePermissions(leadsImportExportRoutes.importLeadsPermission)
  async importLeads(@Body() dto: ImportLeadsDto, @Req() req: AuthenticatedRequest) {
    const result = await this.sourcesService.importLeads(dto, req.user.sub, req.user.userType);
    return {
      success: true,
      message: dto.dryRun ? 'Import preview generated.' : 'Leads imported successfully.',
      data: result,
    };
  }

  @Get(leadsImportExportRoutes.exportLeadsPath)
  @RequirePermissions(leadsImportExportRoutes.exportLeadsPermission)
  async exportLeads(@Req() req: AuthenticatedRequest, @Res() res: Response) {
    const csvContent = await this.pipelineQueries.exportLeadsToCsv(req.user.sub, req.user.userType);
    const filename = `leads_export_${new Date().toISOString().split('T')[0]}.csv`;

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(csvContent);
  }
}
