import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../../database/prisma.service';
import { MediaScanStatus, MediaStatus } from '../../../../generated/prisma/client';
import { LocalStorageProvider } from '../local-storage.provider';
import type { StreamDownloadResult, StreamPreviewResult } from '../types/media-storage.types';

@Injectable()
export class MediaDownloadService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageProvider: LocalStorageProvider,
  ) {}

  /**
   * Prepares attachment binary download.
   */
  async prepareDownload(taskId: string, attachmentId: string): Promise<StreamDownloadResult> {
    const attachment = await this.prisma.mediaAttachment.findFirst({
      where: {
        id: attachmentId,
        entityType: 'TASK',
        entityId: taskId,
      },
      include: {
        media: true,
      },
    });

    if (!attachment || !attachment.media) {
      throw new NotFoundException('Attachment not found for this task.');
    }

    const media = attachment.media;

    if (media.deletedAt !== null || media.status !== MediaStatus.ACTIVE) {
      throw new NotFoundException('Attachment has been deleted.');
    }

    if (media.scanStatus === MediaScanStatus.INFECTED) {
      throw new ForbiddenException('Access Denied: Attachment identified as containing malicious content.');
    }

    if (media.scanStatus !== MediaScanStatus.CLEAN) {
      throw new HttpException(
        {
          statusCode: HttpStatus.LOCKED,
          error: 'Locked',
          message: `Attachment cannot be downloaded because malware scan has not completed or failed (current status: ${media.scanStatus}).`,
        },
        HttpStatus.LOCKED,
      );
    }

    const fileExists = await this.storageProvider.exists(media.storageKey);
    if (!fileExists) {
      throw new NotFoundException('Physical file content is unavailable in storage.');
    }

    const stream = this.storageProvider.createReadStream(media.storageKey);

    return {
      stream,
      originalName: media.originalName,
      mimeType: media.mimeType,
      fileSizeBytes: Number(media.fileSizeBytes),
      sha256: media.checksumSha256,
    };
  }

  /**
   * Prepares attachment preview stream with strict security headers.
   */
  async preparePreview(taskId: string, attachmentId: string): Promise<StreamPreviewResult> {
    const download = await this.prepareDownload(taskId, attachmentId);
    const mime = download.mimeType.toLowerCase();

    // Whitelist supported preview MIME types
    const allowedInlineMimes = new Set([
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/jpg',
      'image/webp',
      'image/gif',
    ]);

    if (!allowedInlineMimes.has(mime) && mime !== 'image/svg+xml') {
      throw new BadRequestException(
        `Inline preview is not supported for MIME type '${mime}'. Please use the download endpoint.`,
      );
    }

    // Force attachment disposition for SVG to neutralize any potential stored XSS
    const isSvg = mime === 'image/svg+xml';
    const contentDisposition = isSvg ? 'attachment' : 'inline';
    const contentSecurityPolicy =
      "default-src 'none'; img-src 'self' data:; style-src 'none'; script-src 'none'; frame-ancestors 'none';";

    return {
      ...download,
      contentDisposition,
      contentSecurityPolicy,
    };
  }
}
