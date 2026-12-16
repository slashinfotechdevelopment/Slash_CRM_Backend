import type { JwtPayload } from '../../auth/types/auth-session.types';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions, RequireAnyPermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { TaskCreateService } from '../services/task-create.service';
import { TaskReadService } from '../services/task-read.service';
import { TaskTagService } from '../services/task-tag.service';
import { TaskRecordWriteService } from '../services/task-record-write.service';
import { TaskAssignmentService } from '../services/task-assignment.service';
import { CreateTaskDto } from '../dto/create-task.dto';
import { UpdateTaskDto } from '../dto/update-task.dto';
import { AssignTaskDto } from '../dto/assign-task.dto';
import { QueryTasksDto } from '../dto/query-tasks.dto';
import { QueryMyTasksDto } from '../dto/query-my-tasks.dto';
import { CreateTaskTagDto } from '../dto/create-task-tag.dto';
import { taskRoutePaths, taskRoutePermissions } from '../routes/tasks.routes';

@ApiTags('Employee Task Management')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(taskRoutePaths.base)
export class TaskRecordsController {
  constructor(
    private readonly taskCreateService: TaskCreateService,
    private readonly taskReadService: TaskReadService,
    private readonly taskTagService: TaskTagService,
    private readonly taskRecordWriteService: TaskRecordWriteService,
    private readonly taskAssignmentService: TaskAssignmentService,
  ) {}

  @Post()
  @RequirePermissions(taskRoutePermissions.create)
  @ApiOperation({
    summary: 'Create a new task',
    description:
      'Creates a new task with an automatically generated atomic task code (e.g. TASK001). For self-assigned tasks, department derives from the creator. For assigned tasks, department derives from the target assignee.',
  })
  @ApiResponse({ status: 201, description: 'Task created successfully.' })
  @ApiResponse({ status: 400, description: 'Validation failure or invalid department/dates.' })
  @ApiResponse({ status: 403, description: 'Insufficient permissions to create or assign task.' })
  async createTask(
    @Body() dto: CreateTaskDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskCreateService.createTask(actor.sub, actor.userType, dto);
  }

  @Get()
  @RequirePermissions(taskRoutePermissions.view)
  @ApiOperation({
    summary: 'List tasks with search, pagination, and multi-dimensional filters',
    description:
      'Retrieves tasks visible to the authenticated user based on role data scope (OWN, ASSIGNED, DEPARTMENT, ALL) and user-type ceilings. Excludes soft-deleted tasks.',
  })
  @ApiResponse({ status: 200, description: 'Paginated task list returned.' })
  @ApiResponse({ status: 403, description: 'Access denied or unsupported data scope.' })
  async findTasks(
    @Query() query: QueryTasksDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskReadService.findTasks(actor.sub, actor.userType, query);
  }

  @Get(taskRoutePaths.findMyTasks)
  @RequirePermissions(taskRoutePermissions.viewOwn)
  @ApiOperation({
    summary: 'List personal tasks assigned to the current user',
    description:
      'Convenience endpoint returning tasks where assigneeId matches the authenticated user, supporting search, status filters, and pagination.',
  })
  @ApiResponse({ status: 200, description: 'User personal task list returned.' })
  async findMyTasks(
    @Query() query: QueryMyTasksDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskReadService.findMyTasks(actor.sub, actor.userType, query);
  }

  @Get(taskRoutePaths.listTags)
  @RequireAnyPermissions(taskRoutePermissions.view, taskRoutePermissions.manageTags)
  @ApiOperation({
    summary: 'List task tags',
    description: 'Retrieves all task taxonomy tags along with task association counts.',
  })
  @ApiResponse({ status: 200, description: 'List of task tags returned.' })
  async listTags() {
    return this.taskTagService.listTags();
  }

  @Post(taskRoutePaths.createTag)
  @RequirePermissions(taskRoutePermissions.manageTags)
  @ApiOperation({
    summary: 'Create or update a task tag',
    description: 'Creates a taxonomy tag with a unique name and optional color badge.',
  })
  @ApiResponse({ status: 201, description: 'Tag created successfully.' })
  @ApiResponse({ status: 400, description: 'Invalid tag name.' })
  @ApiResponse({ status: 403, description: 'Insufficient permissions.' })
  async createTag(@Body() dto: CreateTaskTagDto) {
    return this.taskTagService.createTag(dto);
  }

  @Delete(taskRoutePaths.deleteTag)
  @RequirePermissions(taskRoutePermissions.manageTags)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Delete a task tag',
    description: 'Deletes a taxonomy tag and cascade-removes associations from tasks.',
  })
  @ApiParam({ name: 'tagId', description: 'Tag ID to delete' })
  @ApiResponse({ status: 200, description: 'Tag deleted successfully.' })
  @ApiResponse({ status: 404, description: 'Tag not found.' })
  async deleteTag(@Param('tagId') tagId: string) {
    return this.taskTagService.deleteTag(tagId);
  }

  @Get(taskRoutePaths.findTaskById)
  @RequireAnyPermissions(taskRoutePermissions.view, taskRoutePermissions.viewOwn)
  @ApiOperation({
    summary: 'Get task details by ID',
    description:
      'Retrieves complete task details including relations and recent history if the task is within the actor’s permitted visibility.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Task details returned.' })
  @ApiResponse({ status: 404, description: 'Task not found or access denied.' })
  async findTaskById(
    @Param('id') id: string,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskReadService.findTaskById(id, actor.sub, actor.userType);
  }

  @Patch(taskRoutePaths.updateTask)
  @RequirePermissions(taskRoutePermissions.update)
  @ApiOperation({
    summary: 'Update task fields',
    description:
      'Updates mutable task fields (title, description, priority, category, status, progress, dates, tags). Records status history and activity logs.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Task updated successfully.' })
  @ApiResponse({ status: 400, description: 'Cannot update deleted task or invalid input.' })
  @ApiResponse({ status: 404, description: 'Task not found.' })
  async updateTask(
    @Param('id') id: string,
    @Body() dto: UpdateTaskDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskRecordWriteService.updateTask(id, actor.sub, actor.userType, dto);
  }

  @Patch(taskRoutePaths.reassignTask)
  @RequirePermissions(taskRoutePermissions.assign)
  @ApiOperation({
    summary: 'Assign or reassign task',
    description:
      'Atomically updates task assignee and department using MySQL Tier 1 user locks in ascending order. Inserts immutable TaskAssignmentHistory and TaskActivityLog.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Task reassigned successfully.' })
  @ApiResponse({ status: 400, description: 'Cannot reassign completed/cancelled task or invalid user.' })
  @ApiResponse({ status: 404, description: 'Task not found.' })
  @ApiResponse({ status: 409, description: 'Concurrent reassignment collision.' })
  async reassignTask(
    @Param('id') id: string,
    @Body() dto: AssignTaskDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskAssignmentService.reassignTask(id, actor.sub, actor.userType, dto);
  }

  @Delete(taskRoutePaths.deleteTask)
  @RequirePermissions(taskRoutePermissions.delete)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Soft-delete a task',
    description:
      'Soft-deletes a task by setting deletedAt timestamp. Preserves historical records in task_assignment_histories and task_activity_logs.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Task soft-deleted successfully.' })
  @ApiResponse({ status: 400, description: 'Task already deleted.' })
  @ApiResponse({ status: 404, description: 'Task not found.' })
  async deleteTask(
    @Param('id') id: string,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskRecordWriteService.deleteTask(id, actor.sub, actor.userType);
  }

  @Get(taskRoutePaths.getTaskHistory)
  @RequireAnyPermissions(taskRoutePermissions.viewHistory, taskRoutePermissions.viewOwn)
  @ApiOperation({
    summary: 'Get complete audit history of a task',
    description:
      'Returns assignment history, status transition history, and activity logs for a specific task.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Task history returned.' })
  @ApiResponse({ status: 404, description: 'Task not found.' })
  async getTaskHistory(
    @Param('id') id: string,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskReadService.getTaskHistory(id, actor.sub, actor.userType);
  }
}
