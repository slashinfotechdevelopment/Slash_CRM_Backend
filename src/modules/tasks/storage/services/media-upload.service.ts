import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { BadRequestException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { PrismaService } from '../../../../database/prisma.service';
import { MediaScanStatus, MediaStatus, MediaStorageProvider, MediaType, MediaVisibility } from '../../../../generated/prisma/client';
import { ClamAvScannerService } from './clamav-scanner.service';
import { MediaFileValidation } from '../utils/media-file-validation.util';
import { LocalStorageProvider } from '../local-storage.provider';
import type { BinaryAttachmentResult } from '../types/media-storage.types';

@Injectable()
export class MediaUploadService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageProvider: LocalStorageProvider,
    private readonly clamavScanner: ClamAvScannerService,
  ) {}

  /**
   * Resolves MediaType enum based on detected MIME.
   */
  private resolveMediaType(mime: string): MediaType {
    if (mime.startsWith('image/')) return MediaType.IMAGE;
    if (mime.startsWith('video/')) return MediaType.VIDEO;
    if (
      mime.includes('pdf') ||
      mime.includes('word') ||
      mime.includes('excel') ||
      mime.includes('document') ||
      mime.includes('sheet') ||
      mime.includes('text')
    ) {
      return MediaType.DOCUMENT;
    }
    return MediaType.OTHER;
  }

  /**
   * Sanitizes original filename preventing path traversal, null bytes, and control characters.
   */
  public sanitizeFilename(originalName: string): string {
    if (!originalName || typeof originalName !== 'string') {
      throw new BadRequestException('Filename must be a non-empty string.');
    }

    if (
      originalName.includes('\0') ||
      originalName.includes('..') ||
      originalName.includes('/') ||
      originalName.includes('\\') ||
      originalName.includes(':')
    ) {
      throw new BadRequestException('Filename contains invalid or path traversal characters.');
    }

    const sanitized = path.basename(originalName).trim();
    if (sanitized.length === 0 || sanitized.length > 255) {
      throw new BadRequestException('Filename length must be between 1 and 255 characters.');
    }

    return sanitized;
  }

  /**
   * Handles binary multipart file upload from disk spool.
   */
  async processBinaryUpload(
    taskId: string,
    file: { path: string; originalname: string; mimetype: string; size: number },
    actorUserId: string,
    collection: string = 'attachments',
    customOriginalName?: string,
  ): Promise<BinaryAttachmentResult> {
    const spoolFilePath = file.path;
    const nameToCheck = customOriginalName || file.originalname;
    const sanitizedName = this.sanitizeFilename(nameToCheck);

    let movedPermanentKey: string | null = null;

    try {
      // 1. Deep file validation: Magic bytes, archive inspection, macro detection, SVG checks
      const validation = await MediaFileValidation.validateFile(
        spoolFilePath,
        sanitizedName,
        file.mimetype,
        file.size,
      );

      // 2. Malware scan via ClamAV
      const scanResult = await this.clamavScanner.scanFile(spoolFilePath, file.size);

      // Handle INFECTED files
      if (scanResult.status === MediaScanStatus.INFECTED) {
        const quarantineKey = `.quarantine/${Date.now()}_${crypto.randomBytes(8).toString('hex')}.quarantine`;
        await this.storageProvider.move(
          path.relative(this.storageProvider.getStorageRoot(), spoolFilePath),
          quarantineKey,
        );

        // Strip permissions from quarantined file
        try {
          const qPath = this.storageProvider.resolveSafePath(quarantineKey);
          fs.chmodSync(qPath, 0o000);
        } catch {
          // ignore chmod errors on Windows
        }

        // Persist quarantine metadata in DB for incident response & audit trail
        await this.prisma.$transaction(async (tx) => {
          const media = await tx.media.create({
            data: {
              originalName: sanitizedName,
              storedName: path.basename(quarantineKey),
              storageProvider: MediaStorageProvider.LOCAL,
              storageKey: quarantineKey,
              mimeType: validation.detectedMime,
              fileSizeBytes: BigInt(file.size),
              mediaType: this.resolveMediaType(validation.detectedMime),
              visibility: MediaVisibility.PRIVATE,
              status: MediaStatus.INACTIVE,
              uploadedById: actorUserId,
              checksumSha256: scanResult.scannedSha256,
              scanStatus: MediaScanStatus.INFECTED,
              scanDetails: scanResult.details || `Threat: ${scanResult.threat}`,
            },
          });

          await tx.mediaAttachment.create({
            data: {
              mediaId: media.id,
              entityType: 'TASK',
              entityId: taskId,
              collection: 'quarantine',
            },
          });

          await tx.taskActivityLog.create({
            data: {
              taskId,
              performedBy: actorUserId,
              action: 'TASK_ATTACHMENT_QUARANTINED',
              metadata: {
                mediaId: media.id,
                threat: scanResult.threat,
                originalName: sanitizedName,
                fileSizeBytes: file.size,
              },
            },
          });
        });

        throw new UnprocessableEntityException(
          `Uploaded file contains malicious content (${scanResult.threat}) and has been quarantined.`,
        );
      }

      // 3. Move from spool to permanent storage
      const ext = path.extname(sanitizedName).toLowerCase();
      const storedFileName = `task_${taskId}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
      const targetStorageKey = `tasks/${taskId}/${storedFileName}`;

      const relSpoolKey = path.relative(this.storageProvider.getStorageRoot(), spoolFilePath);
      await this.storageProvider.move(relSpoolKey, targetStorageKey);
      movedPermanentKey = targetStorageKey;

      // Verify integrity after move to permanent storage
      if (scanResult.scannedSha256) {
        const movedSha256 = await this.storageProvider.calculateSha256(targetStorageKey);
        if (movedSha256 !== scanResult.scannedSha256) {
          await this.storageProvider.delete(targetStorageKey).catch(() => {});
          throw new BadRequestException('File integrity verification failed: SHA-256 altered after move.');
        }
      }

      // 4. Create database records in transaction
      return await this.prisma.$transaction(async (tx) => {
        const media = await tx.media.create({
          data: {
            originalName: sanitizedName,
            storedName: storedFileName,
            storageProvider: MediaStorageProvider.LOCAL,
            storageKey: targetStorageKey,
            fileUrl: null, // Private local storage
            mimeType: validation.detectedMime,
            fileSizeBytes: BigInt(file.size),
            mediaType: this.resolveMediaType(validation.detectedMime),
            visibility: MediaVisibility.PRIVATE,
            status: MediaStatus.ACTIVE,
            uploadedById: actorUserId,
            checksumSha256: scanResult.scannedSha256,
            scanStatus: scanResult.status,
            scanDetails: scanResult.details,
          },
        });

        const attachment = await tx.mediaAttachment.create({
          data: {
            mediaId: media.id,
            entityType: 'TASK',
            entityId: taskId,
            collection: collection || 'attachments',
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
              originalName: sanitizedName,
              fileSizeBytes: file.size,
              scanStatus: scanResult.status,
              collection: collection || 'attachments',
            },
          },
        });

        return {
          id: attachment.id,
          mediaId: media.id,
          originalName: media.originalName,
          mimeType: media.mimeType,
          fileSizeBytes: Number(media.fileSizeBytes),
          scanStatus: media.scanStatus,
          scanDetails: media.scanDetails,
          collection: attachment.collection,
          createdAt: attachment.createdAt,
        };
      });
    } catch (err: any) {
      // Compensating action: Delete moved permanent file if DB commit failed
      if (movedPermanentKey) {
        await this.storageProvider.delete(movedPermanentKey).catch(() => {});
      }
      throw err;
    } finally {
      // Guaranteed spool cleanup
      if (fs.existsSync(spoolFilePath)) {
        try {
          fs.unlinkSync(spoolFilePath);
        } catch {
          // ignore cleanup error
        }
      }
    }
  }
}
