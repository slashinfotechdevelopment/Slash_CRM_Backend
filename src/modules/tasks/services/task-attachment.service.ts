import type { TaskAttachmentUpload } from '../types/task-attachment.types';
import { TaskRecordAccessService } from './task-record-access.service';
import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { MediaScanStatus, MediaStatus, MediaStorageProvider, MediaType, MediaVisibility } from '../../../generated/prisma/client';
import { CreateTaskAttachmentDto } from '../dto/create-task-attachment.dto';
import { ALLOWED_MIME_TYPES, MAX_ATTACHMENT_SIZE_BYTES } from '../constants/task-attachment.constants';
import { PrismaService } from '../../../database/prisma.service';
import { MediaUploadService } from '../storage/services/media-upload.service';
import { TaskWorkflowAccessService } from './task-workflow-access.service';
import { MediaDownloadService } from '../storage/services/media-download.service';
import { MediaLifecycleService } from '../storage/services/media-lifecycle.service';

@Injectable()
export class TaskAttachmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mediaUploadService: MediaUploadService,
    private readonly taskWorkflowAccessService: TaskWorkflowAccessService,
    private readonly taskRecordAccessService: TaskRecordAccessService,
    private readonly mediaDownloadService: MediaDownloadService,
    private readonly mediaLifecycleService: MediaLifecycleService,
  ) {}

  /**
   * Attaches an uploaded physical file or validated media metadata to a task.
   */
  async addAttachment(taskId: string, actorUserId: string, actorUserType: string, dto?: CreateTaskAttachmentDto, file?: TaskAttachmentUpload) {
    await this.taskWorkflowAccessService.assertTaskVisible(taskId, actorUserId, actorUserType, 'tasks.attachment');

    if (!['EMPLOYEE', 'SUPER_ADMIN'].includes(actorUserType)) {
      throw new ForbiddenException('Client accounts cannot upload internal task attachments.');
    }

    // 1. Binary file upload via Multer spool
    if (file) {
      const collection = dto?.collection || 'attachments';
      const result = await this.mediaUploadService.processBinaryUpload(
        taskId,
        file,
        actorUserId,
        collection,
        dto?.originalName,
      );

      return {
        success: true,
        message: 'Attachment uploaded successfully.',
        data: result,
      };
    }

    // 2. Metadata-only creation (Phase 6.3.4 backward compatibility)
    if (!dto || !dto.originalName || !dto.mimeType || !dto.fileSizeBytes) {
      throw new BadRequestException('Either an uploaded binary file or complete attachment metadata (originalName, mimeType, fileSizeBytes) must be provided.');
    }

    const normalizedMime = dto.mimeType.trim().toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
      throw new BadRequestException(
        `File type "${dto.mimeType}" is not permitted. Only standard documents, images, and archives are allowed.`,
      );
    }

    if (dto.fileSizeBytes <= 0 || dto.fileSizeBytes > MAX_ATTACHMENT_SIZE_BYTES) {
      throw new BadRequestException(
        `File size must be between 1 byte and 25 MB (${MAX_ATTACHMENT_SIZE_BYTES} bytes).`,
      );
    }

    if (
      dto.originalName.includes('..') ||
      dto.originalName.includes('/') ||
      dto.originalName.includes('\\')
    ) {
      throw new BadRequestException('Invalid filename. Relative path components are forbidden.');
    }

    if (dto.fileUrl) {
      const lowerUrl = dto.fileUrl.toLowerCase();
      if (
        lowerUrl.startsWith('file:') ||
        lowerUrl.includes('c:\\') ||
        lowerUrl.startsWith('/etc') ||
        lowerUrl.startsWith('/var')
      ) {
        throw new BadRequestException('Invalid fileUrl: Local filesystem storage paths are forbidden.');
      }
    }

    const originalName = dto.originalName;
    const fileSizeBytes = BigInt(dto.fileSizeBytes);

    return this.prisma.$transaction(async (tx) => {
      const storedName = `task_${taskId}_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

      const media = await tx.media.create({
        data: {
          originalName,
          storedName,
          storageProvider: MediaStorageProvider.LOCAL,
          storageKey: `tasks/${taskId}/${storedName}`,
          fileUrl: dto.fileUrl || null,
          mimeType: normalizedMime,
          fileSizeBytes,
          mediaType: normalizedMime.startsWith('image/') ? MediaType.IMAGE : MediaType.DOCUMENT,
          visibility: MediaVisibility.PRIVATE,
          status: MediaStatus.ACTIVE,
          uploadedById: actorUserId,
          scanStatus: MediaScanStatus.PENDING,
          scanDetails: 'Metadata attachment (no physical binary uploaded)',
        },
      });

      const attachment = await tx.mediaAttachment.create({
        data: {
          mediaId: media.id,
          entityType: 'TASK',
          entityId: taskId,
          collection: dto.collection || 'attachments',
        },
      });

      await tx.taskActivityLog.create({
        data: {
          taskId,
          performedBy: actorUserId,
          action: 'TASK_ATTACHMENT_ADDED',
          metadata: {
            attachmentId: attachment.id,
            mediaId: media.id,
            originalName: dto.originalName,
            fileSizeBytes: dto.fileSizeBytes,
            collection: dto.collection || 'attachments',
          },
        },
      });

      return {
        success: true,
        message: 'Attachment added successfully.',
        data: {
          id: attachment.id,
          mediaId: media.id,
          originalName: media.originalName,
          mimeType: media.mimeType,
          fileSizeBytes: Number(media.fileSizeBytes),
          fileUrl: media.fileUrl,
          scanStatus: media.scanStatus,
          collection: attachment.collection,
          createdAt: attachment.createdAt,
        },
      };
    });
  }

  /**
   * Lists attachments for a task (excluding infected or deleted files).
   */
  async listAttachments(taskId: string, actorUserId: string, actorUserType: string) {
    await this.taskWorkflowAccessService.assertTaskVisible(taskId, actorUserId, actorUserType, 'tasks.view');

    if (!['EMPLOYEE', 'SUPER_ADMIN'].includes(actorUserType)) {
      throw new ForbiddenException('Client accounts cannot view internal task attachments.');
    }

    const attachments = await this.prisma.mediaAttachment.findMany({
      where: {
        entityType: 'TASK',
        entityId: taskId,
        media: {
          deletedAt: null,
          scanStatus: { not: MediaScanStatus.INFECTED },
        },
      },
      include: {
        media: {
          include: {
            uploadedBy: { select: { id: true, userCode: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const sanitized = attachments.map((att) => ({
      id: att.id,
      mediaId: att.mediaId,
      originalName: att.media.originalName,
      mimeType: att.media.mimeType,
      fileSizeBytes: Number(att.media.fileSizeBytes),
      fileUrl: att.media.fileUrl,
      scanStatus: att.media.scanStatus,
      isReady: att.media.scanStatus === MediaScanStatus.CLEAN,
      collection: att.collection,
      createdAt: att.createdAt,
      uploadedBy: att.media.uploadedBy,
    }));

    return {
      success: true,
      message: 'Task attachments retrieved successfully.',
      data: sanitized,
    };
  }

  /**
   * Downloads an attachment's binary payload.
   */
  async downloadAttachment(taskId: string, attachmentId: string, actorUserId: string, actorUserType: string) {
    await this.taskWorkflowAccessService.assertTaskVisible(taskId, actorUserId, actorUserType, 'tasks.view');

    if (!['EMPLOYEE', 'SUPER_ADMIN'].includes(actorUserType)) {
      throw new ForbiddenException('Client accounts cannot download internal task attachments.');
    }

    return this.mediaDownloadService.prepareDownload(taskId, attachmentId);
  }

  /**
   * Previews an attachment's binary payload with security headers.
   */
  async previewAttachment(taskId: string, attachmentId: string, actorUserId: string, actorUserType: string) {
    await this.taskWorkflowAccessService.assertTaskVisible(taskId, actorUserId, actorUserType, 'tasks.view');

    if (!['EMPLOYEE', 'SUPER_ADMIN'].includes(actorUserType)) {
      throw new ForbiddenException('Client accounts cannot preview internal task attachments.');
    }

    return this.mediaDownloadService.preparePreview(taskId, attachmentId);
  }

  /**
   * Triggers an authorized rescan for an attachment.
   */
  async rescanAttachment(taskId: string, attachmentId: string, actorUserId: string, actorUserType: string) {
    await this.taskWorkflowAccessService.assertTaskVisible(taskId, actorUserId, actorUserType, 'tasks.approve');

    if (!['EMPLOYEE', 'SUPER_ADMIN'].includes(actorUserType)) {
      throw new ForbiddenException('Client accounts cannot trigger attachment rescans.');
    }

    let isAuthorized = actorUserType === 'SUPER_ADMIN';
    if (!isAuthorized) {
      const hasApprove = await this.taskRecordAccessService.checkUserPermission(actorUserId, 'tasks.approve');
      const hasReview = await this.taskRecordAccessService.checkUserPermission(actorUserId, 'tasks.review');
      isAuthorized = hasApprove || hasReview;
    }

    if (!isAuthorized) {
      throw new ForbiddenException('Only authorized reviewers or administrators can trigger malware rescans.');
    }

    return this.mediaLifecycleService.rescanAttachment(taskId, attachmentId, actorUserId);
  }

  /**
   * Deletes a task attachment.
   */
  async deleteAttachment(taskId: string, attachmentId: string, actorUserId: string, actorUserType: string) {
    await this.taskWorkflowAccessService.assertTaskVisible(taskId, actorUserId, actorUserType, 'tasks.attachment');

    if (!['EMPLOYEE', 'SUPER_ADMIN'].includes(actorUserType)) {
      throw new ForbiddenException('Client accounts cannot delete internal task attachments.');
    }

    let isElevated = actorUserType === 'SUPER_ADMIN';
    if (!isElevated) {
      const canApprove = await this.taskRecordAccessService.checkUserPermission(actorUserId, 'tasks.approve');
      const canManage = await this.taskRecordAccessService.checkUserPermission(actorUserId, 'tasks.update');
      isElevated = canApprove || canManage;
    }

    return this.mediaLifecycleService.deleteAttachment(taskId, attachmentId, actorUserId, isElevated);
  }
}
