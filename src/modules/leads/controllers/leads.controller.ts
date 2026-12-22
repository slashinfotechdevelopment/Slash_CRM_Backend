import { leadsRoutes } from '../routes/leads.routes';
import type { AuthenticatedRequest } from '../../auth/types/auth-session.types';
import { LeadReadsService } from '../services/lead-reads.service';
import { LeadAssignmentService } from '../services/lead-assignment.service';
import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Req,
  Ip,
  Headers,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { LeadsService } from '../services/leads.service';
import { LeadPipelineService } from '../services/lead-pipeline.service';
import {
  CreateLeadDto,
  UpdateLeadDto,
  QueryLeadsDto,
  AssignLeadDto,
  QualifyLeadDto,
  ChangeLeadStatusDto,
} from '../dto/lead.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';

@Controller(leadsRoutes.prefix)
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class LeadsController {
  constructor(
    private readonly leadsService: LeadsService,
    private readonly leadReadsService: LeadReadsService,
    private readonly leadAssignmentService: LeadAssignmentService,
    private readonly pipelineService: LeadPipelineService,
  ) {}

  @Post()
  @RequirePermissions(leadsRoutes.createPermission)
  async create(
    @Body() dto: CreateLeadDto,
    @Req() req: AuthenticatedRequest,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const lead = await this.leadsService.create(
      dto,
      req.user.sub,
      ip,
      userAgent,
    );
    return {
      success: true,
      message: 'Lead created successfully.',
      data: lead,
    };
  }

  @Get()
  @RequirePermissions(leadsRoutes.findAllPermission)
  async findAll(@Query() query: QueryLeadsDto, @Req() req: AuthenticatedRequest) {
    const result = await this.leadReadsService.findAll(
      query,
      req.user.sub,
      req.user.userType,
    );
    return {
      success: true,
      message: 'Leads retrieved successfully.',
      data: result,
    };
  }

  @Get(leadsRoutes.findOnePath)
  @RequirePermissions(leadsRoutes.findOnePermission)
  async findOne(@Param('id') id: string, @Req() req: AuthenticatedRequest, @Query('archived') archived?: string) {
    const lead = await this.leadReadsService.findOne(
      id,
      req.user.sub,
      req.user.userType,
      archived === 'true',
    );
    return {
      success: true,
      message: 'Lead details retrieved successfully.',
      data: lead,
    };
  }

  @Put(leadsRoutes.updatePath)
  @RequirePermissions(leadsRoutes.updatePermission)
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateLeadDto,
    @Req() req: AuthenticatedRequest,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const updated = await this.leadsService.update(
      id,
      dto,
      req.user.sub,
      req.user.userType,
      ip,
      userAgent,
    );
    return {
      success: true,
      message: 'Lead updated successfully.',
      data: updated,
    };
  }

  @Delete(leadsRoutes.removePath)
  @RequirePermissions(leadsRoutes.removePermission)
  async remove(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.leadsService.remove(
      id,
      req.user.sub,
      req.user.userType,
      ip,
      userAgent,
    );
  }

  @Post(leadsRoutes.restorePath)
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(leadsRoutes.restorePermission)
  async restore(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const restored = await this.leadsService.restore(
      id,
      req.user.sub,
      ip,
      userAgent,
    );
    return {
      success: true,
      message: 'Lead restored successfully.',
      data: restored,
    };
  }

  @Post(leadsRoutes.assignPath)
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(leadsRoutes.assignPermission)
  async assign(
    @Param('id') id: string,
    @Body() dto: AssignLeadDto,
    @Req() req: AuthenticatedRequest,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const lead = await this.leadAssignmentService.assignLead(
      id,
      dto,
      req.user.sub,
      req.user.userType,
      ip,
      userAgent,
    );
    return {
      success: true,
      message: 'Lead assignment updated successfully.',
      data: lead,
    };
  }

  @Post(leadsRoutes.qualifyPath)
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(leadsRoutes.qualifyPermission)
  async qualify(
    @Param('id') id: string,
    @Body() dto: QualifyLeadDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const lead = await this.pipelineService.qualifyLead(
      id,
      dto,
      req.user.sub,
      req.user.userType,
    );
    return {
      success: true,
      message: 'Lead qualification updated successfully.',
      data: lead,
    };
  }

  @Post(leadsRoutes.changeStatusPath)
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(leadsRoutes.changeStatusPermission)
  async changeStatus(
    @Param('id') id: string,
    @Body() dto: ChangeLeadStatusDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const lead = await this.pipelineService.changeStatus(
      id,
      dto,
      req.user.sub,
      req.user.userType,
    );
    return {
      success: true,
      message: 'Lead status updated successfully.',
      data: lead,
    };
  }

}
