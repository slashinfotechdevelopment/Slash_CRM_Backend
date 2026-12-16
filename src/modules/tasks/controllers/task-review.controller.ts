import type { JwtPayload } from '../../auth/types/auth-session.types';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions, RequireAnyPermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { TaskReviewService } from '../services/task-review.service';
import { TaskReviewDecisionService } from '../services/task-review-decision.service';
import { TaskLifecycleService } from '../services/task-lifecycle.service';
import { SubmitTaskDto } from '../dto/submit-task.dto';
import { ApproveTaskReviewDto } from '../dto/approve-task-review.dto';
import { RequestChangesDto } from '../dto/request-changes.dto';
import { RejectTaskReviewDto } from '../dto/reject-task-review.dto';
import { taskRoutePaths, taskRoutePermissions } from '../routes/tasks.routes';

@ApiTags('Employee Task Management')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(taskRoutePaths.base)
export class TaskReviewController {
  constructor(
    private readonly taskReviewService: TaskReviewService,
    private readonly taskReviewDecisionService: TaskReviewDecisionService,
    private readonly taskLifecycleService: TaskLifecycleService,
  ) {}

  // ===========================================================================
  // PHASE 6.3.4: TASK WORKFLOW & REVIEWS
  // ===========================================================================
  @Post(taskRoutePaths.submitTask)
  @RequirePermissions(taskRoutePermissions.submit)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Submit an assigned task for review',
    description:
      'Transitions task from IN_PROGRESS / TODO / ON_HOLD / REOPENED to IN_REVIEW. Auto-pauses running timer if active. Creates a new TaskReview cycle round and records status history.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Task submitted for review successfully.' })
  @ApiResponse({ status: 400, description: 'Invalid task status or unassigned task.' })
  @ApiResponse({ status: 403, description: 'You can only submit tasks assigned to you.' })
  @ApiResponse({ status: 404, description: 'Task not found.' })
  async submitTask(
    @Param('id') id: string,
    @Body() dto: SubmitTaskDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskReviewService.submitTaskForReview(id, actor.sub, actor.userType, dto);
  }

  @Post(taskRoutePaths.approveTask)
  @RequirePermissions(taskRoutePermissions.approve)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Approve latest pending task review and complete task',
    description:
      'Approves the pending review, sets task status to COMPLETED and progress to 100%. Enforces strict anti-self-approval so assignees cannot approve their own work.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Review approved and task completed.' })
  @ApiResponse({ status: 400, description: 'Task is not in review or already completed.' })
  @ApiResponse({ status: 403, description: 'Anti-self-approval or insufficient review permissions.' })
  @ApiResponse({ status: 404, description: 'Task or pending review not found.' })
  async approveTask(
    @Param('id') id: string,
    @Body() dto: ApproveTaskReviewDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskReviewDecisionService.approveTaskReview(id, undefined, actor.sub, actor.userType, dto);
  }

  @Post(taskRoutePaths.approveTaskReview)
  @RequirePermissions(taskRoutePermissions.approve)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Approve a specific task review round',
    description: 'Approves the specified review round and completes the task.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiParam({ name: 'reviewId', description: 'Review ID' })
  @ApiResponse({ status: 200, description: 'Review approved and task completed.' })
  @ApiResponse({ status: 403, description: 'Anti-self-approval or insufficient permissions.' })
  @ApiResponse({ status: 404, description: 'Task or review not found.' })
  async approveTaskReview(
    @Param('id') id: string,
    @Param('reviewId') reviewId: string,
    @Body() dto: ApproveTaskReviewDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskReviewDecisionService.approveTaskReview(id, reviewId, actor.sub, actor.userType, dto);
  }

  @Post(taskRoutePaths.requestChanges)
  @RequireAnyPermissions(taskRoutePermissions.review, taskRoutePermissions.approve)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Request changes on latest pending review (reopens task)',
    description:
      'Moves task status from IN_REVIEW to REOPENED with required feedback. Preserves review history and enforces anti-self-review.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Changes requested and task reopened.' })
  @ApiResponse({ status: 400, description: 'Task is not in review.' })
  @ApiResponse({ status: 403, description: 'Anti-self-approval or insufficient permissions.' })
  @ApiResponse({ status: 404, description: 'Task or pending review not found.' })
  async requestChanges(
    @Param('id') id: string,
    @Body() dto: RequestChangesDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskReviewDecisionService.requestChangesOnReview(id, undefined, actor.sub, actor.userType, dto);
  }

  @Post(taskRoutePaths.requestChangesOnReview)
  @RequireAnyPermissions(taskRoutePermissions.review, taskRoutePermissions.approve)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Request changes on a specific review round',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiParam({ name: 'reviewId', description: 'Review ID' })
  async requestChangesOnReview(
    @Param('id') id: string,
    @Param('reviewId') reviewId: string,
    @Body() dto: RequestChangesDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskReviewDecisionService.requestChangesOnReview(id, reviewId, actor.sub, actor.userType, dto);
  }

  @Post(taskRoutePaths.rejectTask)
  @RequirePermissions(taskRoutePermissions.approve)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reject latest pending task review',
    description: 'Rejects the submitted work deliverable and reopens the task for redesign.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Review rejected successfully.' })
  @ApiResponse({ status: 403, description: 'Anti-self-approval or insufficient permissions.' })
  @ApiResponse({ status: 404, description: 'Task or pending review not found.' })
  async rejectTask(
    @Param('id') id: string,
    @Body() dto: RejectTaskReviewDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskReviewDecisionService.rejectTaskReview(id, undefined, actor.sub, actor.userType, dto);
  }

  @Post(taskRoutePaths.rejectTaskReview)
  @RequirePermissions(taskRoutePermissions.approve)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reject a specific review round',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiParam({ name: 'reviewId', description: 'Review ID' })
  async rejectTaskReview(
    @Param('id') id: string,
    @Param('reviewId') reviewId: string,
    @Body() dto: RejectTaskReviewDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskReviewDecisionService.rejectTaskReview(id, reviewId, actor.sub, actor.userType, dto);
  }

  @Get(taskRoutePaths.listReviews)
  @RequireAnyPermissions(taskRoutePermissions.view, taskRoutePermissions.viewOwn)
  @ApiOperation({
    summary: 'List review cycles and history for a task',
    description:
      'Returns all review rounds for a task ordered by roundNumber ascending, including submitter, reviewer, outcome, feedback, and timestamps.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Task review history returned.' })
  @ApiResponse({ status: 404, description: 'Task not found.' })
  async listReviews(
    @Param('id') id: string,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskReviewService.listTaskReviews(id, actor.sub, actor.userType);
  }

  @Post(taskRoutePaths.cancelTask)
  @RequirePermissions(taskRoutePermissions.update)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancel a task explicitly',
    description: 'Marks task CANCELLED and auto-pauses any active timer. Records audit status history.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Task cancelled successfully.' })
  @ApiResponse({ status: 400, description: 'Cannot cancel a completed task.' })
  @ApiResponse({ status: 404, description: 'Task not found.' })
  async cancelTask(
    @Param('id') id: string,
    @Body('reason') reason: string,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskLifecycleService.cancelTask(id, actor.sub, actor.userType, reason);
  }

  @Post(taskRoutePaths.reopenTask)
  @RequirePermissions(taskRoutePermissions.approve)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reopen a completed or cancelled task',
    description: 'Reopens a COMPLETED or CANCELLED task. Requires supervisor or admin privileges.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Task reopened successfully.' })
  @ApiResponse({ status: 400, description: 'Task is not completed or cancelled.' })
  @ApiResponse({ status: 403, description: 'Insufficient permissions.' })
  @ApiResponse({ status: 404, description: 'Task not found.' })
  async reopenTask(
    @Param('id') id: string,
    @Body('reason') reason: string,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskLifecycleService.reopenTask(id, actor.sub, actor.userType, reason);
  }
}
