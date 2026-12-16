import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../auth/types/auth-session.types';
import { LeavePolicyService } from '../services/leave-policy.service';
import { CreateLeaveTypeDto } from '../dto/create-leave-type.dto';
import { UpdateLeaveTypeDto } from '../dto/update-leave-type.dto';
import { CreatePolicyVersionDto } from '../dto/create-policy-version.dto';
import { CreateWeeklyOffPolicyDto } from '../dto/create-weekly-off-policy.dto';
import { QueryWeeklyOffPoliciesDto } from '../dto/query-leave.dto';
import { leaveRoutePaths, leaveRoutePermissions } from '../routes/leave.routes';

@ApiTags('Leave Management')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(leaveRoutePaths.base)
export class LeavePolicyController {
  constructor(
    private readonly policyService: LeavePolicyService,
  ) {}

  // =========================================================================
  // LEAVE TYPES & POLICIES
  // =========================================================================
  @Post(leaveRoutePaths.createLeaveType)
  @RequirePermissions(leaveRoutePermissions.manageTypes)
  @ApiOperation({ summary: 'Create a new leave type with initial policy version' })
  @ApiResponse({ status: 201, description: 'Leave type created successfully.' })
  async createLeaveType(
    @Body() dto: CreateLeaveTypeDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const data = await this.policyService.createLeaveType(dto, user.sub);
    return {
      success: true,
      message: 'Leave type created successfully.',
      data,
    };
  }

  @Get(leaveRoutePaths.getLeaveTypes)
  @ApiOperation({ summary: 'List all leave types with current active policy version' })
  @ApiResponse({ status: 200, description: 'Leave types retrieved successfully.' })
  async getLeaveTypes(@Query('includeInactive') includeInactive?: boolean) {
    const data = await this.policyService.getLeaveTypes(includeInactive);
    return {
      success: true,
      message: 'Leave types retrieved successfully.',
      data,
    };
  }

  @Get(leaveRoutePaths.getLeaveTypeById)
  @ApiOperation({ summary: 'Get single leave type by ID with all policy versions' })
  @ApiResponse({ status: 200, description: 'Leave type retrieved successfully.' })
  async getLeaveTypeById(@Param('id') id: string) {
    const data = await this.policyService.getLeaveTypeById(id);
    return {
      success: true,
      message: 'Leave type retrieved successfully.',
      data,
    };
  }

  @Patch(leaveRoutePaths.updateLeaveType)
  @RequirePermissions(leaveRoutePermissions.manageTypes)
  @ApiOperation({ summary: 'Update leave type metadata' })
  @ApiResponse({ status: 200, description: 'Leave type updated successfully.' })
  async updateLeaveType(
    @Param('id') id: string,
    @Body() dto: UpdateLeaveTypeDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const data = await this.policyService.updateLeaveType(id, dto, user.sub);
    return {
      success: true,
      message: 'Leave type updated successfully.',
      data,
    };
  }

  @Post(leaveRoutePaths.createPolicyVersion)
  @RequirePermissions(leaveRoutePermissions.managePolicies)
  @ApiOperation({ summary: 'Create a new policy version for an existing leave type' })
  @ApiResponse({ status: 201, description: 'Policy version created successfully.' })
  async createPolicyVersion(
    @Param('id') id: string,
    @Body() dto: CreatePolicyVersionDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const data = await this.policyService.createPolicyVersion(id, dto, user.sub);
    return {
      success: true,
      message: 'Policy version created successfully.',
      data,
    };
  }

  @Post(leaveRoutePaths.createWeeklyOffPolicy)
  @RequirePermissions(leaveRoutePermissions.manageWeeklyOffs)
  @ApiOperation({ summary: 'Create a weekly-off policy' })
  @ApiResponse({ status: 201, description: 'Weekly-off policy created successfully.' })
  async createWeeklyOffPolicy(
    @Body() dto: CreateWeeklyOffPolicyDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const data = await this.policyService.createWeeklyOffPolicy(dto, user.sub);
    return {
      success: true,
      message: 'Weekly-off policy created successfully.',
      data,
    };
  }

  @Get(leaveRoutePaths.getWeeklyOffPolicies)
  @ApiOperation({ summary: 'List weekly-off policies' })
  @ApiResponse({ status: 200, description: 'Weekly-off policies retrieved successfully.' })
  async getWeeklyOffPolicies(@Query() query: QueryWeeklyOffPoliciesDto) {
    const data = await this.policyService.getWeeklyOffPolicies(query);
    return {
      success: true,
      message: 'Weekly-off policies retrieved successfully.',
      data,
    };
  }
}
