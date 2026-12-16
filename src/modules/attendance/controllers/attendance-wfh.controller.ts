import { attendanceWfhRoutes } from '../routes/attendance-wfh.routes';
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
import { AttendanceWfhRequestService } from '../services/attendance-wfh-request.service';
import { AttendanceWfhReviewService } from '../services/attendance-wfh-review.service';
import { AttendanceWfhQueryService } from '../services/attendance-wfh-query.service';
import { CreateWfhRequestDto } from '../dto/create-wfh-request.dto';
import { RejectWfhRequestDto } from '../dto/reject-wfh-request.dto';
import { QueryWfhRequestsDto } from '../dto/query-wfh-requests.dto';

@ApiTags('Attendance - Work From Home (WFH)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(attendanceWfhRoutes.prefix)
export class AttendanceWfhController {
  constructor(private readonly attendanceWfhRequestService: AttendanceWfhRequestService,
    private readonly attendanceWfhReviewService: AttendanceWfhReviewService,
    private readonly attendanceWfhQueryService: AttendanceWfhQueryService,) {}

  @Post()
  @RequirePermissions(attendanceWfhRoutes.createRequestPermission)
  @ApiOperation({
    summary: 'Submit a WFH request',
    description:
      'Creates a new Work-From-Home authorization request for a specified date or date range. Validates date order and prevents overlapping requests.',
  })
  @ApiResponse({ status: 201, description: 'WFH request submitted.' })
  @ApiResponse({ status: 400, description: 'Invalid date range.' })
  @ApiResponse({ status: 409, description: 'Overlapping pending or approved WFH request exists.' })
  async createRequest(
    @Body() dto: CreateWfhRequestDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.attendanceWfhRequestService.createRequest(actor.sub, dto, actor.sub);
  }

  @Get(attendanceWfhRoutes.getMyRequestsPath)
  @RequirePermissions(attendanceWfhRoutes.getMyRequestsPermission)
  @ApiOperation({
    summary: 'List own WFH requests',
    description:
      'Retrieves the authenticated employee’s own WFH requests without needing manager approval permissions.',
  })
  @ApiResponse({ status: 200, description: 'Paginated list of own WFH requests.' })
  async getMyRequests(
    @Query() query: QueryWfhRequestsDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.attendanceWfhQueryService.getMyRequests(actor.sub, query);
  }

  @Get()
  @RequirePermissions(attendanceWfhRoutes.getScopedRequestsPermission)
  @ApiOperation({
    summary: 'List WFH requests (manager view)',
    description:
      'Retrieves WFH requests scoped by the manager’s effective data scope.',
  })
  @ApiResponse({ status: 200, description: 'Paginated WFH requests within data scope.' })
  @ApiResponse({ status: 403, description: 'Insufficient data scope to view requested employee records.' })
  async getScopedRequests(
    @Query() query: QueryWfhRequestsDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.attendanceWfhQueryService.getScopedRequests(
      actor.sub,
      actor.userType,
      query,
    );
  }

  @Post(attendanceWfhRoutes.approveRequestPath)
  @Patch(attendanceWfhRoutes.approveRequestPath2)
  @RequirePermissions(attendanceWfhRoutes.approveRequestPermission)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Approve WFH request',
    description:
      'Approves a pending WFH request under Level 6 lock. Note: WFH approval authorizes remote work; it does NOT automatically create attendance sessions or mark an employee present.',
  })
  @ApiResponse({ status: 200, description: 'WFH request approved.' })
  @ApiResponse({ status: 400, description: 'Request is no longer pending.' })
  @ApiResponse({ status: 403, description: 'Self-approval is strictly prohibited or outside data scope.' })
  @ApiResponse({ status: 404, description: 'Request not found.' })
  async approveRequest(@Param('id') id: string, @CurrentUser() actor: JwtPayload) {
    return this.attendanceWfhReviewService.approveRequest(id, actor.sub, actor.userType);
  }

  @Post(attendanceWfhRoutes.rejectRequestPath)
  @Patch(attendanceWfhRoutes.rejectRequestPath2)
  @RequirePermissions(attendanceWfhRoutes.rejectRequestPermission)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reject WFH request',
    description:
      'Rejects a pending WFH request under Level 6 lock. Disallows self-review.',
  })
  @ApiResponse({ status: 200, description: 'WFH request rejected.' })
  @ApiResponse({ status: 400, description: 'Request is no longer pending.' })
  @ApiResponse({ status: 403, description: 'Self-review is strictly prohibited or outside data scope.' })
  @ApiResponse({ status: 404, description: 'Request not found.' })
  async rejectRequest(
    @Param('id') id: string,
    @Body() dto: RejectWfhRequestDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.attendanceWfhReviewService.rejectRequest(id, actor.sub, actor.userType, dto);
  }

  @Post(attendanceWfhRoutes.cancelRequestPath)
  @RequirePermissions(attendanceWfhRoutes.cancelRequestPermission)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancel own pending WFH request',
    description:
      'Allows an employee to cancel their own pending WFH request under Level 6 lock.',
  })
  @ApiResponse({ status: 200, description: 'WFH request cancelled.' })
  @ApiResponse({ status: 400, description: 'Request is no longer pending.' })
  @ApiResponse({ status: 403, description: 'Cannot cancel another user’s request.' })
  @ApiResponse({ status: 404, description: 'Request not found.' })
  async cancelRequest(@Param('id') id: string, @CurrentUser() actor: JwtPayload) {
    return this.attendanceWfhRequestService.cancelRequest(id, actor.sub);
  }
}

