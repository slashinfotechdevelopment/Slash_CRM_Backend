import * as fs from 'fs';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../../database/prisma.service';
import { AuditAction, MediaScanStatus, MediaStatus } from '../../../../generated/prisma/client';
import { ClamAvScannerService } from './clamav-scanner.service';
import { LocalStorageProvider } from '../local-storage.provider';

@Injectable()
export class MediaLifecycleService {
  private readonly logger = new Logger('MediaStorageService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly storageProvider: LocalStorageProvider,
    private readonly clamavScanner: ClamAvScannerService,
  ) {}

  /**
   * Triggers an authorized rescan with concurrency lock and SHA-256 integrity verification.
   */
  async rescanAttachment(
    taskId: string,
    attachmentId: string,
    actorUserId: string,
  ): Promise<{
    success: boolean;
    message: string;
    scanStatus: MediaScanStatus;
    data?: {
      mediaId: string;
      attachmentId: string;
      scanStatus: MediaScanStatus;
    };
  }> {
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
      throw new NotFoundException('Attachment not found.');
    }

    const media = attachment.media;

    // Concurrency Lock: Atomic conditional transition to SCANNING
    const lockResult = await this.prisma.media.updateMany({
      where: {
        id: media.id,
        scanStatus: {
          in: [MediaScanStatus.PENDING, MediaScanStatus.QUARANTINED, MediaScanStatus.FAILED],
        },
        deletedAt: null,
      },
      data: {
        scanStatus: MediaScanStatus.SCANNING,
        scanDetails: `Rescan initiated by ${actorUserId} at ${new Date().toISOString()}`,
      },
    });

    if (lockResult.count === 0) {
      throw new ConflictException(
        'Attachment is currently undergoing a scan, already clean, or has been deleted.',
      );
    }

    const physicalPath = this.storageProvider.resolveSafePath(media.storageKey);
    if (!fs.existsSync(physicalPath)) {
      await this.prisma.media.update({
        where: { id: media.id },
        data: {
          scanStatus: MediaScanStatus.FAILED,
          status: MediaStatus.INACTIVE,
          scanDetails: 'Physical file missing during rescan',
        },
      });
      throw new NotFoundException('Physical file missing from storage.');
    }

    // SHA-256 pre-scan validation: Ensure file has not been altered on disk
    if (media.checksumSha256) {
      const diskSha256 = await this.storageProvider.calculateSha256(media.storageKey);
      if (diskSha256 !== media.checksumSha256) {
        await this.prisma.media.update({
          where: { id: media.id },
          data: {
            scanStatus: MediaScanStatus.FAILED,
            status: MediaStatus.INACTIVE,
            scanDetails: 'Integrity check failed: on-disk SHA-256 mismatch before rescan',
          },
        });
        this.logger.error(
          `Security Alert: Checksum mismatch on media ${media.id}! Expected ${media.checksumSha256}, got ${diskSha256}.`,
        );
        throw new BadRequestException('File integrity verification failed prior to scanning.');
      }
    }

    // Scan file via ClamAV
    const scanResult = await this.clamavScanner.scanFile(physicalPath, Number(media.fileSizeBytes));

    // Post-scan tamper detection: Ensure checksum did not change during scanning
    if (media.checksumSha256 && scanResult.scannedSha256 && scanResult.scannedSha256 !== media.checksumSha256) {
      await this.prisma.media.update({
        where: { id: media.id },
        data: {
          scanStatus: MediaScanStatus.FAILED,
          status: MediaStatus.INACTIVE,
          scanDetails: 'Integrity check failed: on-disk SHA-256 altered during scan',
        },
      });
      this.logger.error(
        `Security Alert: Checksum altered during scan on media ${media.id}! Expected ${media.checksumSha256}, got ${scanResult.scannedSha256}.`,
      );
      throw new BadRequestException('File integrity verification failed: content changed during scan.');
    }

    if (scanResult.status === MediaScanStatus.CLEAN) {
      let finalKey = media.storageKey;

      // If file was previously quarantined, move back to permanent tasks directory
      if (media.storageKey.startsWith('.quarantine')) {
        finalKey = `tasks/${taskId}/${media.storedName}`;
        await this.storageProvider.move(media.storageKey, finalKey);
      }

      await this.prisma.media.update({
        where: { id: media.id },
        data: {
          scanStatus: MediaScanStatus.CLEAN,
          status: MediaStatus.ACTIVE,
          storageKey: finalKey,
          checksumSha256: scanResult.scannedSha256,
          scanDetails: `Rescan clean: ${scanResult.details || 'OK'}`,
        },
      });

      await this.prisma.taskActivityLog.create({
        data: {
          taskId,
          performedBy: actorUserId,
          action: 'TASK_ATTACHMENT_RESCANNED',
          metadata: {
            mediaId: media.id,
            attachmentId,
            outcome: 'CLEAN',
          },
        },
      });

      await this.prisma.auditLog.create({
        data: {
          actorUserId,
          action: AuditAction.STATUS_CHANGE,
          module: 'TASKS',
          entityType: 'MEDIA',
          entityId: media.id,
          oldValues: { scanStatus: media.scanStatus },
          newValues: {
            scanStatus: MediaScanStatus.CLEAN,
            reason: 'ADMIN_TRIGGERED_RESCAN',
          },
        },
      });

      return {
        success: true,
        message: 'Attachment successfully rescanned and marked clean.',
        scanStatus: MediaScanStatus.CLEAN,
        data: {
          mediaId: media.id,
          attachmentId,
          scanStatus: MediaScanStatus.CLEAN,
        },
      };
    } else {
      // Scan was not clean (INFECTED or FAILED)
      await this.prisma.media.update({
        where: { id: media.id },
        data: {
          scanStatus: scanResult.status,
          scanDetails: scanResult.details || 'Rescan detected threat or failed',
        },
      });

      return {
        success: false,
        message: `Attachment rescan resulted in status: ${scanResult.status}.`,
        scanStatus: scanResult.status,
        data: {
          mediaId: media.id,
          attachmentId,
          scanStatus: scanResult.status,
        },
      };
    }
  }

  /**
   * Soft-deletes a task attachment and its associated media.
   */
  async deleteAttachment(
    taskId: string,
    attachmentId: string,
    actorUserId: string,
    isElevated: boolean,
  ): Promise<{ success: boolean; message: string }> {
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
      throw new NotFoundException('Attachment not found.');
    }

    const media = attachment.media;

    if (!isElevated && media.uploadedById !== actorUserId) {
      throw new ForbiddenException('Only the author or an authorized reviewer/admin can delete this attachment.');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.media.update({
        where: { id: media.id },
        data: {
          deletedAt: new Date(),
          status: MediaStatus.INACTIVE,
        },
      });

      await tx.mediaAttachment.delete({
        where: { id: attachment.id },
      });

      await tx.taskActivityLog.create({
        data: {
          taskId,
          performedBy: actorUserId,
          action: 'TASK_ATTACHMENT_REMOVED',
          metadata: {
            attachmentId: attachment.id,
            mediaId: media.id,
            originalName: media.originalName,
          },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: AuditAction.DELETE,
          module: 'TASKS',
          entityType: 'MEDIA_ATTACHMENT',
          entityId: attachment.id,
          oldValues: {
            mediaId: media.id,
            originalName: media.originalName,
          },
          newValues: { deleted: true },
        },
      });
    });

    return {
      success: true,
      message: 'Attachment deleted successfully.',
    };
  }
}
