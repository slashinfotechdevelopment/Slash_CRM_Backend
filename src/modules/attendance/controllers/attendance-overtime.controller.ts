import { attendanceOvertimeRoutes } from '../routes/attendance-overtime.routes';
import type { JwtPayload } from '../../auth/types/auth-session.types';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { AttendanceOvertimeRequestService } from '../services/attendance-overtime-request.service';
import { AttendanceOvertimeReviewService } from '../services/attendance-overtime-review.service';
import { AttendanceOvertimeQueryService } from '../services/attendance-overtime-query.service';
import { CreateOvertimeRequestDto } from '../dto/create-overtime-request.dto';
import { ApproveOvertimeRequestDto } from '../dto/approve-overtime-request.dto';
import { RejectOvertimeRequestDto } from '../dto/reject-overtime-request.dto';
import { QueryOvertimeRequestsDto } from '../dto/query-overtime-requests.dto';

@ApiTags('Attendance - Overtime Requests')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(attendanceOvertimeRoutes.prefix)
export class AttendanceOvertimeController {
  constructor(
    private readonly attendanceOvertimeRequestService: AttendanceOvertimeRequestService,
    private readonly attendanceOvertimeReviewService: AttendanceOvertimeReviewService,
    private readonly attendanceOvertimeQueryService: AttendanceOvertimeQueryService,
  ) {}

  @Post()
  @RequirePermissions(attendanceOvertimeRoutes.createRequestPermission)
  @ApiOperation({
    summary: 'Submit an overtime request',
    description:
      'Creates a new overtime authorization request with interval validation and overtime limit enforcement.',
  })
  @ApiResponse({ status: 201, description: 'Overtime request submitted.' })
  @ApiResponse({ status: 400, description: 'Invalid intervals or exceeds limit without override permission.' })
  @ApiResponse({ status: 409, description: 'Overlapping pending or approved request exists.' })
  async createRequest(
    @Body() dto: CreateOvertimeRequestDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.attendanceOvertimeRequestService.createRequest(
      actor.sub,
      dto,
      actor.sub,
      actor.userType,
    );
  }

  @Get(attendanceOvertimeRoutes.getMyRequestsPath)
  @RequirePermissions(attendanceOvertimeRoutes.getMyRequestsPermission)
  @ApiOperation({
    summary: 'List own overtime requests',
    description:
      'Retrieves the authenticated employee’s own overtime requests without needing manager approval permissions.',
  })
  @ApiResponse({ status: 200, description: 'Paginated list of own overtime requests.' })
  async getMyRequests(
    @Query() query: QueryOvertimeRequestsDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.attendanceOvertimeQueryService.getMyRequests(actor.sub, query);
  }

  @Get()
  @RequirePermissions(attendanceOvertimeRoutes.getScopedRequestsPermission)
  @ApiOperation({
    summary: 'List overtime requests (manager view)',
    description:
      'Retrieves overtime requests filtered by the manager’s effective data scope.',
  })
  @ApiResponse({ status: 200, description: 'Paginated overtime requests within data scope.' })
  @ApiResponse({ status: 403, description: 'Insufficient data scope to view requested employee records.' })
  async getScopedRequests(
    @Query() query: QueryOvertimeRequestsDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.attendanceOvertimeQueryService.getScopedRequests(
      actor.sub,
      actor.userType,
      query,
    );
  }

  @Post(attendanceOvertimeRoutes.approveRequestPath)
  @Patch(attendanceOvertimeRoutes.approveRequestPath2)
  @RequirePermissions(attendanceOvertimeRoutes.approveRequestPermission)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Approve overtime request',
    description:
      'Authorizes an overtime window under Level 5 locks and triggers deterministic recalculation if an attendance record exists. Disallows self-approval.',
  })
  @ApiResponse({ status: 200, description: 'Overtime request approved.' })
  @ApiResponse({ status: 400, description: 'Request is no longer pending.' })
  @ApiResponse({ status: 403, description: 'Self-approval is strictly prohibited or outside data scope.' })
  @ApiResponse({ status: 404, description: 'Request not found.' })
  async approveRequest(
    @Param('id') id: string,
    @Body() dto: ApproveOvertimeRequestDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.attendanceOvertimeReviewService.approveRequest(
      id,
      actor.sub,
      actor.userType,
      dto,
    );
  }

  @Post(attendanceOvertimeRoutes.rejectRequestPath)
  @Patch(attendanceOvertimeRoutes.rejectRequestPath2)
  @RequirePermissions(attendanceOvertimeRoutes.rejectRequestPermission)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reject overtime request',
    description:
      'Rejects a pending overtime request under Level 5 locks. Disallows self-review.',
  })
  @ApiResponse({ status: 200, description: 'Overtime request rejected.' })
  @ApiResponse({ status: 400, description: 'Request is no longer pending.' })
  @ApiResponse({ status: 403, description: 'Self-review is strictly prohibited or outside data scope.' })
  @ApiResponse({ status: 404, description: 'Request not found.' })
  async rejectRequest(
    @Param('id') id: string,
    @Body() dto: RejectOvertimeRequestDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.attendanceOvertimeReviewService.rejectRequest(
      id,
      actor.sub,
      actor.userType,
      dto,
    );
  }

  @Post(attendanceOvertimeRoutes.cancelRequestPath)
  @RequirePermissions(attendanceOvertimeRoutes.cancelRequestPermission)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancel own pending overtime request',
    description:
      'Allows an employee to cancel their own pending overtime request under Level 5 lock.',
  })
  @ApiResponse({ status: 200, description: 'Overtime request cancelled.' })
  @ApiResponse({ status: 400, description: 'Request is no longer pending.' })
  @ApiResponse({ status: 403, description: 'Cannot cancel another user’s request.' })
  @ApiResponse({ status: 404, description: 'Request not found.' })
  async cancelRequest(@Param('id') id: string, @CurrentUser() actor: JwtPayload) {
    return this.attendanceOvertimeRequestService.cancelRequest(id, actor.sub);
  }
}

