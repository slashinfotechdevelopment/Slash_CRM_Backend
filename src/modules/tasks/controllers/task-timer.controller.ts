import type { JwtPayload } from '../../auth/types/auth-session.types';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions, RequireAnyPermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { TaskTimerStartService } from '../services/task-timer-start.service';
import { TaskTimerStopService } from '../services/task-timer-stop.service';
import { TaskTimerStatusService } from '../services/task-timer-status.service';
import { TaskTimeQueryService } from '../services/task-time-query.service';
import { PlayTaskTimerDto } from '../dto/play-task-timer.dto';
import { PauseTaskTimerDto } from '../dto/pause-task-timer.dto';
import { ResumeTaskTimerDto } from '../dto/resume-task-timer.dto';
import { StopTaskTimerDto } from '../dto/stop-task-timer.dto';
import { QueryTaskTimeEntriesDto } from '../dto/query-task-time-entries.dto';
import { QueryTaskTimeSummaryDto } from '../dto/query-task-time-summary.dto';
import { QueryMyTimeSummaryDto } from '../dto/query-my-time-summary.dto';
import { taskRoutePaths, taskRoutePermissions } from '../routes/tasks.routes';

@ApiTags('Employee Task Management')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(taskRoutePaths.base)
export class TaskTimerController {
  constructor(
    private readonly taskTimerStartService: TaskTimerStartService,
    private readonly taskTimerStopService: TaskTimerStopService,
    private readonly taskTimerStatusService: TaskTimerStatusService,
    private readonly taskTimeQueryService: TaskTimeQueryService,
  ) {}

  @Get(taskRoutePaths.getActiveTimer)
  @RequirePermissions(taskRoutePermissions.timerViewActive)
  @ApiOperation({
    summary: 'Get active task timer',
    description:
      'Retrieves the authenticated employee’s currently running task timer or active open pause, with server-computed live elapsed seconds.',
  })
  @ApiResponse({ status: 200, description: 'Active timer status returned.' })
  async getActiveTimer(@CurrentUser() actor: JwtPayload) {
    return this.taskTimerStatusService.getActiveTimer(actor.sub, actor.userType);
  }

  @Get(taskRoutePaths.getMyTimeSummary)
  @RequireAnyPermissions(taskRoutePermissions.timeViewOwn, taskRoutePermissions.timeViewSummary)
  @ApiOperation({
    summary: 'Get personal working time summary',
    description:
      'Aggregates total actual working time, pause duration, daily breakdown (split across Asia/Kolkata midnight boundaries), and task-wise distribution for the authenticated employee.',
  })
  @ApiResponse({ status: 200, description: 'Personal time summary returned.' })
  async getMyTimeSummary(
    @Query() query: QueryMyTimeSummaryDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskTimerStatusService.getMyTimeSummary(actor.sub, query, actor.userType);
  }

  @Post(taskRoutePaths.playTimer)
  @RequirePermissions(taskRoutePermissions.timerPlay)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Start or resume working on a task',
    description:
      'Starts an immutable work interval on the specified task. Automatically pauses any other running task for this employee with reason TASK_SWITCH. If task is in TODO status, advances to IN_PROGRESS.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Timer started successfully.' })
  @ApiResponse({ status: 400, description: 'Cannot start timer on completed or cancelled task.' })
  @ApiResponse({ status: 403, description: 'You can only operate timers on tasks assigned to you.' })
  @ApiResponse({ status: 404, description: 'Task not found.' })
  @ApiResponse({ status: 409, description: 'Concurrent timer conflict.' })
  async playTimer(
    @Param('id') id: string,
    @Body() dto: PlayTaskTimerDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskTimerStartService.playTimer(id, actor.sub, actor.userType, dto, actor.sessionId);
  }

  @Post(taskRoutePaths.pauseTimer)
  @RequirePermissions(taskRoutePermissions.timerPause)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Pause the running task timer with a reason',
    description:
      'Closes the active work interval using server time, calculates elapsed working duration, and creates an open pause record with the specified manual reason.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Timer paused successfully.' })
  @ApiResponse({ status: 400, description: 'No active running timer or invalid pause reason.' })
  @ApiResponse({ status: 403, description: 'You can only operate timers on tasks assigned to you.' })
  async pauseTimer(
    @Param('id') id: string,
    @Body() dto: PauseTaskTimerDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskTimerStopService.pauseTimer(id, actor.sub, actor.userType, dto);
  }

  @Post(taskRoutePaths.resumeTimer)
  @RequirePermissions(taskRoutePermissions.timerResume)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Resume a previously paused task',
    description:
      'Closes the open pause on this task, creates a new immutable work interval, and auto-pauses any other running task if necessary.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Timer resumed successfully.' })
  @ApiResponse({ status: 400, description: 'Cannot resume completed or cancelled task.' })
  @ApiResponse({ status: 403, description: 'You can only operate timers on tasks assigned to you.' })
  async resumeTimer(
    @Param('id') id: string,
    @Body() dto: ResumeTaskTimerDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskTimerStartService.resumeTimer(id, actor.sub, actor.userType, dto, actor.sessionId);
  }

  @Post(taskRoutePaths.stopTimer)
  @RequirePermissions(taskRoutePermissions.timerStop)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Explicitly stop the current task work session',
    description:
      'Ends the active work interval or closes any open pause on this task. Preserves all history without marking the task COMPLETED.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Timer stopped successfully.' })
  @ApiResponse({ status: 400, description: 'No active timer or pause found to stop.' })
  @ApiResponse({ status: 403, description: 'You can only operate timers on tasks assigned to you.' })
  async stopTimer(
    @Param('id') id: string,
    @Body() dto: StopTaskTimerDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskTimerStopService.stopTimer(id, actor.sub, actor.userType, dto);
  }

  @Get(taskRoutePaths.getTimeEntries)
  @RequireAnyPermissions(taskRoutePermissions.timeView, taskRoutePermissions.timeViewOwn)
  @ApiOperation({
    summary: 'Get task work intervals and pause history',
    description:
      'Retrieves paginated work intervals and associated pause details for a task. Ordinary employees only see their own time entries; authorized supervisors see entries according to their data scope.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Time entries returned.' })
  @ApiResponse({ status: 404, description: 'Task not found or access denied.' })
  async getTimeEntries(
    @Param('id') id: string,
    @Query() query: QueryTaskTimeEntriesDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskTimeQueryService.getTimeEntries(id, actor.sub, actor.userType, query);
  }

  @Get(taskRoutePaths.getTimeSummary)
  @RequireAnyPermissions(taskRoutePermissions.timeViewSummary, taskRoutePermissions.timeViewOwn)
  @ApiOperation({
    summary: 'Get task-wise working time summary',
    description:
      'Aggregates actual working seconds and pause seconds for a task with daily splits at Asia/Kolkata midnight boundaries.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Task time summary returned.' })
  @ApiResponse({ status: 404, description: 'Task not found or access denied.' })
  async getTimeSummary(
    @Param('id') id: string,
    @Query() query: QueryTaskTimeSummaryDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskTimeQueryService.getTimeSummary(id, actor.sub, actor.userType, query);
  }
}
