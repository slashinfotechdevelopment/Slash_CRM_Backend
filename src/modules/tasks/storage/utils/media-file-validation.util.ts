import { BadRequestException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { FORBIDDEN_EXTENSIONS } from '../../constants/media-file-policy.constants';
import { validateZipArchiveHardened } from './media-archive-validation.util';
import { validateMagicBytes, validateOleDocument, validateSvgContent } from './media-format-validation.util';

export interface FileValidationResult {
  valid: boolean;
  detectedMime: string;
  isArchive: boolean;
  isOfficeDocument: boolean;
  warning?: string;
}

export class MediaFileValidation {
  /**
   * Performs deep multi-layer validation of an uploaded file spooled on disk.
   */
  public static async validateFile(
    filePath: string,
    originalName: string,
    claimedMime: string,
    fileSizeBytes: number,
  ): Promise<FileValidationResult> {
    if (!fs.existsSync(filePath)) {
      throw new BadRequestException('Uploaded file does not exist on disk.');
    }

    const ext = path.extname(originalName).toLowerCase();
    if (FORBIDDEN_EXTENSIONS.has(ext)) {
      throw new BadRequestException(`File extension '${ext}' is strictly prohibited for security.`);
    }

    // 1. Magic byte verification
    const detectedMime = validateMagicBytes(filePath, claimedMime, ext);

    const isZipBased =
      detectedMime === 'application/zip' ||
      detectedMime === 'application/x-zip-compressed' ||
      detectedMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      detectedMime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

    const isOffice =
      detectedMime === 'application/msword' ||
      detectedMime === 'application/vnd.ms-excel' ||
      detectedMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      detectedMime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

    // 2. Safe in-memory ZIP inspection for ZIP and OpenXML formats
    if (isZipBased) {
      validateZipArchiveHardened(filePath, fileSizeBytes, isOffice);
    }

    // 3. OLECF legacy Office macro check (.doc / .xls)
    if (detectedMime === 'application/msword' || detectedMime === 'application/vnd.ms-excel') {
      validateOleDocument(filePath);
    }

    // 4. SVG Deep Inspection
    if (detectedMime === 'image/svg+xml') {
      validateSvgContent(filePath);
    }

    return {
      valid: true,
      detectedMime,
      isArchive: isZipBased && !isOffice,
      isOfficeDocument: isOffice,
    };
  }
}
