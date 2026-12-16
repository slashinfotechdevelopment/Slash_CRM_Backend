import type { JwtPayload } from '../../auth/types/auth-session.types';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions, RequireAnyPermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { TaskCommentService } from '../services/task-comment.service';
import { CreateTaskCommentDto } from '../dto/create-task-comment.dto';
import { UpdateTaskCommentDto } from '../dto/update-task-comment.dto';
import { QueryTaskCommentsDto } from '../dto/query-task-comments.dto';
import { taskRoutePaths, taskRoutePermissions } from '../routes/tasks.routes';

@ApiTags('Employee Task Management')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(taskRoutePaths.base)
export class TaskCollaborationController {
  constructor(
    private readonly taskCommentService: TaskCommentService,
  ) {}

  // ===========================================================================
  // PHASE 6.3.4: COMMENTS & COLLABORATION
  // ===========================================================================
  @Post(taskRoutePaths.addComment)
  @RequirePermissions(taskRoutePermissions.comment)
  @ApiOperation({
    summary: 'Add a comment or threaded reply to a task',
    description: 'Adds a collaboration comment. Supports parentId for threaded discussion and isInternal flag.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 201, description: 'Comment added successfully.' })
  @ApiResponse({ status: 400, description: 'Invalid parent comment or client internal comment violation.' })
  @ApiResponse({ status: 404, description: 'Task not found.' })
  async addComment(
    @Param('id') id: string,
    @Body() dto: CreateTaskCommentDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskCommentService.addComment(id, actor.sub, actor.userType, dto);
  }

  @Get(taskRoutePaths.listComments)
  @RequireAnyPermissions(taskRoutePermissions.view, taskRoutePermissions.viewOwn)
  @ApiOperation({
    summary: 'List comments for a task',
    description: 'Retrieves non-deleted comments ordered chronologically. Automatically hides internal comments from client users.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Task comments returned.' })
  @ApiResponse({ status: 404, description: 'Task not found.' })
  async listComments(
    @Param('id') id: string,
    @Query() query: QueryTaskCommentsDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskCommentService.listComments(id, actor.sub, actor.userType, query);
  }

  @Patch(taskRoutePaths.updateComment)
  @RequirePermissions(taskRoutePermissions.comment)
  @ApiOperation({
    summary: 'Update an existing comment',
    description: 'Updates comment text and marks isEdited: true. Only the original author or Super Admin can edit.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiParam({ name: 'commentId', description: 'Comment ID' })
  @ApiResponse({ status: 200, description: 'Comment updated successfully.' })
  @ApiResponse({ status: 403, description: 'You can only edit your own comments.' })
  @ApiResponse({ status: 404, description: 'Comment not found.' })
  async updateComment(
    @Param('id') id: string,
    @Param('commentId') commentId: string,
    @Body() dto: UpdateTaskCommentDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskCommentService.updateComment(id, commentId, actor.sub, actor.userType, dto);
  }

  @Delete(taskRoutePaths.deleteComment)
  @RequirePermissions(taskRoutePermissions.comment)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Delete a comment',
    description: 'Soft-deletes a comment preserving audit history. Author or authorized admin can delete.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiParam({ name: 'commentId', description: 'Comment ID' })
  @ApiResponse({ status: 200, description: 'Comment deleted successfully.' })
  @ApiResponse({ status: 403, description: 'Insufficient permissions.' })
  @ApiResponse({ status: 404, description: 'Comment not found.' })
  async deleteComment(
    @Param('id') id: string,
    @Param('commentId') commentId: string,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskCommentService.deleteComment(id, commentId, actor.sub, actor.userType);
  }
}
