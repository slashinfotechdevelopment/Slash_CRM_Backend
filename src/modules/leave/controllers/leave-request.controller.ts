import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../auth/types/auth-session.types';
import { LeaveApplicationService } from '../services/leave-application.service';
import { LeaveQueryService } from '../services/leave-query.service';
import { LeaveReviewService } from '../services/leave-review.service';
import { LeaveCancellationService } from '../services/leave-cancellation.service';
import { ApplyLeaveRequestDto } from '../dto/apply-leave-request.dto';
import { ReviewLeaveRequestDto } from '../dto/review-leave-request.dto';
import { CreateCancellationRequestDto } from '../dto/create-cancellation-request.dto';
import { ReviewCancellationRequestDto } from '../dto/review-cancellation-request.dto';
import { QueryLeaveRequestsDto } from '../dto/query-leave.dto';
import { leaveRoutePaths, leaveRoutePermissions } from '../routes/leave.routes';

@ApiTags('Leave Management')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(leaveRoutePaths.base)
export class LeaveRequestController {
  constructor(
    private readonly applicationService: LeaveApplicationService,
    private readonly queryService: LeaveQueryService,
    private readonly reviewService: LeaveReviewService,
    private readonly cancellationService: LeaveCancellationService,
  ) {}

  // =========================================================================
  // LEAVE APPLICATIONS & WORKFLOW
  // =========================================================================
  @Post(leaveRoutePaths.applyLeaveRequest)
  @RequirePermissions(leaveRoutePermissions.apply)
  @ApiOperation({ summary: 'Apply for leave with pessimistic locking and ledger logging' })
  @ApiResponse({ status: 201, description: 'Leave request submitted successfully.' })
  async applyLeaveRequest(
    @Body() dto: ApplyLeaveRequestDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const data = await this.applicationService.applyLeaveRequest(dto, user.sub);
    return {
      success: true,
      message: 'Leave request submitted successfully.',
      data,
    };
  }

  @Get(leaveRoutePaths.getMyLeaveRequests)
  @ApiOperation({ summary: 'List current user leave requests' })
  @ApiResponse({ status: 200, description: 'User leave requests retrieved successfully.' })
  async getMyLeaveRequests(
    @Query() query: QueryLeaveRequestsDto,
    @CurrentUser() user: JwtPayload,
  ) {
    query.userId = user.sub;
    const data = await this.queryService.getLeaveRequests(query);
    return {
      success: true,
      message: 'My leave requests retrieved successfully.',
      data,
    };
  }

  @Get(leaveRoutePaths.getLeaveRequests)
  @RequirePermissions(leaveRoutePermissions.viewRequests)
  @ApiOperation({ summary: 'List all leave requests with filters (HR / Manager)' })
  @ApiResponse({ status: 200, description: 'Leave requests retrieved successfully.' })
  async getLeaveRequests(@Query() query: QueryLeaveRequestsDto) {
    const data = await this.queryService.getLeaveRequests(query);
    return {
      success: true,
      message: 'Leave requests retrieved successfully.',
      data,
    };
  }

  @Get(leaveRoutePaths.getLeaveRequestById)
  @ApiOperation({ summary: 'Get single leave request details, approvals, and transactions' })
  @ApiResponse({ status: 200, description: 'Leave request details retrieved successfully.' })
  async getLeaveRequestById(@Param('id') id: string) {
    const data = await this.queryService.getLeaveRequestById(id);
    return {
      success: true,
      message: 'Leave request retrieved successfully.',
      data,
    };
  }

  @Post(leaveRoutePaths.reviewLeaveRequest)
  @RequirePermissions(leaveRoutePermissions.approve)
  @ApiOperation({ summary: 'Approve or reject a pending leave request' })
  @ApiResponse({ status: 200, description: 'Leave request decision recorded successfully.' })
  async reviewLeaveRequest(
    @Param('id') id: string,
    @Body() dto: ReviewLeaveRequestDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const data = await this.reviewService.reviewLeaveRequest(id, dto, user.sub);
    return {
      success: true,
      message: `Leave request ${dto.decision.toLowerCase()} successfully.`,
      data,
    };
  }

  @Post(leaveRoutePaths.cancelLeaveRequest)
  @ApiOperation({ summary: 'Cancel pending leave or request cancellation for approved leave' })
  @ApiResponse({ status: 200, description: 'Leave cancellation processed.' })
  async cancelLeaveRequest(
    @Param('id') id: string,
    @Body() dto: CreateCancellationRequestDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const data = await this.cancellationService.cancelLeaveRequest(id, dto, user.sub);
    return {
      success: true,
      message: data.message,
      data,
    };
  }

  @Post(leaveRoutePaths.reviewCancellationRequest)
  @RequirePermissions(leaveRoutePermissions.approve)
  @ApiOperation({ summary: 'Review and approve/reject cancellation of an approved leave' })
  @ApiResponse({ status: 200, description: 'Cancellation review recorded.' })
  async reviewCancellationRequest(
    @Param('id') id: string,
    @Body() dto: ReviewCancellationRequestDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const data = await this.cancellationService.reviewCancellationRequest(id, dto, user.sub);
    return {
      success: true,
      message: `Cancellation request ${dto.decision.toLowerCase()} successfully.`,
      data,
    };
  }
}
