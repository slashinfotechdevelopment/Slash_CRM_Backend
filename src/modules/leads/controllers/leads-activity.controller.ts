import { leadsActivityRoutes } from '../routes/leads-activity.routes';
import type { AuthenticatedRequest } from '../../auth/types/auth-session.types';
import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Param,
  Query,
  ParseEnumPipe,
  UseGuards,
  Req,
} from '@nestjs/common';
import { LeadActivitiesService } from '../services/lead-activities.service';
import { LeadFollowUpsService } from '../services/lead-followups.service';
import {
  CreateLeadActivityDto,
  CreateLeadFollowUpDto,
  UpdateLeadFollowUpDto,
} from '../dto/lead.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { FollowUpStatus } from '../../../generated/prisma/client';

@Controller(leadsActivityRoutes.prefix)
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class LeadsActivityController {
  constructor(
    private readonly activitiesService: LeadActivitiesService,
    private readonly followUpsService: LeadFollowUpsService,
  ) {}

  @Post(leadsActivityRoutes.createActivityPath)
  @RequirePermissions(leadsActivityRoutes.createActivityPermission)
  async createActivity(
    @Param('id') leadId: string,
    @Body() dto: CreateLeadActivityDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const activity = await this.activitiesService.createActivity(
      leadId,
      dto,
      req.user.sub,
      req.user.userType,
    );
    return {
      success: true,
      message: 'Lead activity logged successfully.',
      data: activity,
    };
  }

  @Get(leadsActivityRoutes.getTimelinePath)
  @RequirePermissions(leadsActivityRoutes.getTimelinePermission)
  async getTimeline(@Param('id') leadId: string, @Req() req: AuthenticatedRequest, @Query('archived') archived?: string) {
    const timeline = await this.activitiesService.getLeadTimeline(leadId, req.user.sub, req.user.userType, archived === 'true');
    return {
      success: true,
      message: 'Lead activity timeline retrieved successfully.',
      data: timeline,
    };
  }

  @Post(leadsActivityRoutes.createFollowUpPath)
  @RequirePermissions(leadsActivityRoutes.createFollowUpPermission)
  async createFollowUp(
    @Param('id') leadId: string,
    @Body() dto: CreateLeadFollowUpDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const followUp = await this.followUpsService.createFollowUp(
      leadId,
      dto,
      req.user.sub,
      req.user.userType,
    );
    return {
      success: true,
      message: 'Follow-up scheduled successfully.',
      data: followUp,
    };
  }

  @Get(leadsActivityRoutes.getMyFollowUpsPath)
  @RequirePermissions(leadsActivityRoutes.getMyFollowUpsPermission)
  async getMyFollowUps(
    @Query('status', new ParseEnumPipe(FollowUpStatus, { optional: true })) status?: FollowUpStatus,
    @Req() req?: AuthenticatedRequest,
  ) {
    const actor = req!.user;
    const followUps = await this.followUpsService.getFollowUps(
      undefined,
      actor.sub,
      status,
      actor.sub,
      actor.userType,
    );
    return {
      success: true,
      message: 'My follow-ups retrieved successfully.',
      data: followUps,
    };
  }

  @Put(leadsActivityRoutes.updateFollowUpPath)
  @RequirePermissions(leadsActivityRoutes.updateFollowUpPermission)
  async updateFollowUp(
    @Param('id') followUpId: string,
    @Body() dto: UpdateLeadFollowUpDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const updated = await this.followUpsService.updateFollowUp(
      followUpId,
      dto,
      req.user.sub,
      req.user.userType,
    );
    return {
      success: true,
      message: 'Follow-up updated successfully.',
      data: updated,
    };
  }
}
