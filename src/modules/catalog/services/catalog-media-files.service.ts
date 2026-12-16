import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { extname } from 'node:path';
import { CatalogMediaPurpose, MediaScanStatus, MediaType } from '../../../generated/prisma/enums';
import { ClamAvScannerService } from '../../tasks/storage/services/clamav-scanner.service';
import { MediaFileValidation } from '../../tasks/storage/utils/media-file-validation.util';
import { LocalStorageProvider } from '../../tasks/storage/local-storage.provider';
import { MediaUploadService } from '../../tasks/storage/services/media-upload.service';

const raster: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const pdf: Record<string, string> = { '.pdf': 'application/pdf' };
const imageOnly = [CatalogMediaPurpose.BANNER, CatalogMediaPurpose.SERVICE_IMAGE];
const maxImage = 10 * 1024 * 1024;
const maxDocument = 25 * 1024 * 1024;

export interface CatalogUpload {
  filename: string;
  path: string;
  originalname: string;
  mimetype: string;
  size: number;
}

@Injectable()
export class CatalogMediaFilesService {
  constructor(
    private readonly storage: LocalStorageProvider,
    private readonly scanner: ClamAvScannerService,
    private readonly taskMedia: MediaUploadService,
  ) {}

  async stage(file: CatalogUpload | undefined, purpose: CatalogMediaPurpose, offeringId: string) {
    if (!file) throw new BadRequestException('Choose a file to upload.');
    const spool = '.tmp_spool/' + file.filename;
    const source = this.storage.resolveSafePath(spool);
    if (source !== file.path || !/^spool_\d+_[a-f0-9]+\.tmp$/.test(file.filename))
      throw new BadRequestException('Invalid upload spool.');
    let key: string | undefined;
    try {
      const name = this.taskMedia.sanitizeFilename(file.originalname);
      const extension = extname(name).toLowerCase();
      const image = imageOnly.some((value) => value === purpose);
      const allowed = image ? raster : purpose === CatalogMediaPurpose.SUPPORTING_DOCUMENT
        ? { ...pdf, ...raster } : pdf;
      if (file.size < 1 || file.size > (image ? maxImage : maxDocument) ||
          !Object.hasOwn(allowed, extension) || allowed[extension] !== file.mimetype)
        throw new BadRequestException('The file size, extension or content type is unsupported for this attachment.');
      const inspected = await MediaFileValidation.validateFile(source, name, file.mimetype, file.size);
      if (!inspected.valid || inspected.detectedMime !== allowed[extension])
        throw new BadRequestException('The file contents do not match the attachment type.');
      const scan = await this.scanner.scanFile(source, file.size);
      const storedName = randomUUID() + extension;
      const storageKey = 'catalog/' + offeringId + '/' + storedName;
      if (scan.status !== MediaScanStatus.INFECTED) {
        key = storageKey;
        const saved = await this.storage.writeStream(storageKey, createReadStream(source));
        if (saved.bytesWritten !== file.size || saved.sha256 !== scan.scannedSha256)
          throw new BadRequestException('The upload changed during verification.');
      }
      return {
        originalName: name, storedName, storageKey, mimeType: inspected.detectedMime,
        fileSizeBytes: BigInt(file.size), mediaType: image || Boolean(raster[extension]) ? MediaType.IMAGE : MediaType.DOCUMENT,
        checksumSha256: scan.scannedSha256, scanStatus: scan.status,
      };
    } catch (error) {
      if (key) await this.storage.delete(key);
      throw error;
    } finally {
      await this.storage.delete(spool);
    }
  }

  scan(key: string, size: number) {
    return this.scanner.scanFile(this.storage.resolveSafePath(key), size);
  }

  async read(key: string, checksum: string | null) {
    if (!key.startsWith('catalog/') || !checksum || !(await this.storage.exists(key)) ||
        await this.storage.calculateSha256(key) !== checksum)
      throw new NotFoundException('Catalog attachment file is unavailable.');
    return this.storage.createReadStream(key);
  }

  removeUncommitted(key: string) {
    return this.storage.delete(key);
  }
}
