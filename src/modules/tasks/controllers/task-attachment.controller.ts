import type { TaskAttachmentUpload } from '../types/task-attachment.types';
import type { JwtPayload } from '../../auth/types/auth-session.types';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { getTaskAttachmentMulterOptions } from '../storage/config/multer-task-attachment.config';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions, RequireAnyPermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { TaskAttachmentService } from '../services/task-attachment.service';
import { CreateTaskAttachmentDto } from '../dto/create-task-attachment.dto';
import { taskRoutePaths, taskRoutePermissions } from '../routes/tasks.routes';

@ApiTags('Employee Task Management')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(taskRoutePaths.base)
export class TaskAttachmentController {
  constructor(
    private readonly taskAttachmentService: TaskAttachmentService,
  ) {}

  // ===========================================================================
  // PHASE 6.3.6: ATTACHMENTS (BINARY UPLOAD, DOWNLOAD, PREVIEW, RESCAN)
  // ===========================================================================
  @Post(taskRoutePaths.addAttachment)
  @RequirePermissions(taskRoutePermissions.attachment)
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', getTaskAttachmentMulterOptions()))
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({
    summary: 'Upload binary file attachment or attach validated media metadata to a task',
    description:
      'Uploads a physical binary file (multipart/form-data) or attaches metadata (JSON). Validates allowed MIME types, max 25MB file size, magic bytes, and performs ClamAV scanning.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 201, description: 'Attachment created successfully.' })
  @ApiResponse({ status: 400, description: 'Disallowed file type, size exceeded, or path traversal.' })
  @ApiResponse({ status: 403, description: 'Client users cannot attach internal files.' })
  @ApiResponse({ status: 404, description: 'Task not found.' })
  @ApiResponse({ status: 413, description: 'File size exceeds 25 MB limit.' })
  @ApiResponse({ status: 422, description: 'File contains malware and was quarantined.' })
  async addAttachment(
    @Param('id') id: string,
    @CurrentUser() actor: JwtPayload,
    @Body() dto?: CreateTaskAttachmentDto,
    @UploadedFile() file?: TaskAttachmentUpload,
  ) {
    return this.taskAttachmentService.addAttachment(id, actor.sub, actor.userType, dto, file);
  }

  @Get(taskRoutePaths.listAttachments)
  @RequireAnyPermissions(taskRoutePermissions.view, taskRoutePermissions.viewOwn)
  @ApiOperation({
    summary: 'List attachments for a task',
    description: 'Retrieves sanitized attachment metadata. Disallows client account access to internal files.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Task attachments returned.' })
  @ApiResponse({ status: 403, description: 'Client accounts cannot access internal attachments.' })
  @ApiResponse({ status: 404, description: 'Task not found.' })
  async listAttachments(
    @Param('id') id: string,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskAttachmentService.listAttachments(id, actor.sub, actor.userType);
  }

  @Get(taskRoutePaths.downloadAttachment)
  @RequireAnyPermissions(taskRoutePermissions.view, taskRoutePermissions.viewOwn)
  @ApiOperation({
    summary: 'Download attachment binary stream',
    description:
      'Downloads the physical file binary for clean scanned attachments. Blocks access for unscanned (PENDING) or malicious files.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiParam({ name: 'attachmentId', description: 'Attachment ID' })
  @ApiResponse({ status: 200, description: 'Binary file stream.' })
  @ApiResponse({ status: 403, description: 'Client accounts or infected files cannot be downloaded.' })
  @ApiResponse({ status: 404, description: 'Attachment or physical file not found.' })
  @ApiResponse({ status: 423, description: 'Attachment is locked pending malware scan.' })
  async downloadAttachment(
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @CurrentUser() actor: JwtPayload,
    @Res() res: Response,
  ) {
    const fileResult = await this.taskAttachmentService.downloadAttachment(
      id,
      attachmentId,
      actor.sub,
      actor.userType,
    );

    const safeName = encodeURIComponent(fileResult.originalName);
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('Content-Type', fileResult.mimeType);
    res.setHeader('Content-Length', fileResult.fileSizeBytes);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (fileResult.sha256) {
      res.setHeader('X-Checksum-Sha256', fileResult.sha256);
    }

    fileResult.stream.pipe(res);
  }

  @Get(taskRoutePaths.previewAttachment)
  @RequireAnyPermissions(taskRoutePermissions.view, taskRoutePermissions.viewOwn)
  @ApiOperation({
    summary: 'Preview attachment binary stream with safe sandbox headers',
    description:
      'Renders images or PDF files inline with strict CSP sandboxing. Non-previewable types must be downloaded.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiParam({ name: 'attachmentId', description: 'Attachment ID' })
  @ApiResponse({ status: 200, description: 'Inline file preview stream.' })
  @ApiResponse({ status: 400, description: 'File type does not support inline preview.' })
  @ApiResponse({ status: 403, description: 'Client accounts or infected files cannot be previewed.' })
  @ApiResponse({ status: 404, description: 'Attachment or physical file not found.' })
  @ApiResponse({ status: 423, description: 'Attachment is locked pending malware scan.' })
  async previewAttachment(
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @CurrentUser() actor: JwtPayload,
    @Res() res: Response,
  ) {
    const previewResult = await this.taskAttachmentService.previewAttachment(
      id,
      attachmentId,
      actor.sub,
      actor.userType,
    );

    const safeName = encodeURIComponent(previewResult.originalName);
    res.setHeader('Content-Disposition', `${previewResult.contentDisposition}; filename="${safeName}"`);
    res.setHeader('Content-Type', previewResult.mimeType);
    res.setHeader('Content-Length', previewResult.fileSizeBytes);
    res.setHeader('Content-Security-Policy', previewResult.contentSecurityPolicy);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (previewResult.sha256) {
      res.setHeader('X-Checksum-Sha256', previewResult.sha256);
    }

    previewResult.stream.pipe(res);
  }

  @Post(taskRoutePaths.rescanAttachment)
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @RequireAnyPermissions(taskRoutePermissions.approve, taskRoutePermissions.review)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Trigger an administrative malware rescan',
    description:
      'Performs an authoritative ClamAV rescan of a quarantined or pending attachment. Revalidates SHA-256 integrity and releases file only if ClamAV confirms clean.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiParam({ name: 'attachmentId', description: 'Attachment ID' })
  @ApiResponse({ status: 200, description: 'Rescan completed.' })
  @ApiResponse({ status: 403, description: 'Insufficient permissions for rescan.' })
  @ApiResponse({ status: 404, description: 'Attachment not found.' })
  @ApiResponse({ status: 409, description: 'Attachment is currently undergoing a scan or already clean.' })
  async rescanAttachment(
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskAttachmentService.rescanAttachment(id, attachmentId, actor.sub, actor.userType);
  }

  @Delete(taskRoutePaths.deleteAttachment)
  @RequirePermissions(taskRoutePermissions.attachment)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Delete a task attachment',
    description: 'Soft-deletes the attachment media and removes mapping. Author or admin can delete.',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiParam({ name: 'attachmentId', description: 'Attachment ID' })
  @ApiResponse({ status: 200, description: 'Attachment deleted successfully.' })
  @ApiResponse({ status: 403, description: 'Insufficient permissions.' })
  @ApiResponse({ status: 404, description: 'Attachment not found.' })
  async deleteAttachment(
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @CurrentUser() actor: JwtPayload,
  ) {
    return this.taskAttachmentService.deleteAttachment(id, attachmentId, actor.sub, actor.userType);
  }
}
