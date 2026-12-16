import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException, StreamableFile } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { extname } from 'node:path';
import type { Media } from '../../../generated/prisma/client';
import { bad, idText } from '../../settings/utils/settings-input.util';
import type { Tx } from '../../settings/services/settings-store.service';
import { ClamAvScannerService } from '../../tasks/storage/services/clamav-scanner.service';
import { MediaFileValidation } from '../../tasks/storage/utils/media-file-validation.util';
import { LocalStorageProvider } from '../../tasks/storage/local-storage.provider';
import { hash } from './issued-documents.service';

export type Upload = { originalname: string; mimetype: string; size: number; buffer: Buffer };
const formats: Record<string, string> = { '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };
export const maxCommercialUpload = 5 * 1024 * 1024;

@Injectable()
export class CommercialMediaService {
  constructor(private readonly storage: LocalStorageProvider, private readonly scanner: ClamAvScannerService) {}

  async prepare(file: Upload | undefined, prefix: string, actor?: string) {
    if (!file) bad('attachment file');
    if (!this.scanner.isEnabled()) throw new ServiceUnavailableException('Attachment scanning is unavailable.');
    const extension = extname(file.originalname).toLowerCase(), mimeType = formats[extension];
    if (!mimeType || file.mimetype !== mimeType || file.size < 1 || file.size > maxCommercialUpload || file.buffer.length !== file.size)
      bad('attachment type or size');
    const originalName = file.originalname.replace(/[^A-Za-z0-9_. -]/g, '_').slice(-120);
    const storedName = randomUUID() + extension, storageKey = prefix + storedName;
    const spool = '.tmp_spool/commercial-' + storedName;
    try {
      await this.storage.writeStream(spool, Readable.from([file.buffer]));
      const source = this.storage.resolveSafePath(spool);
      const inspected = await MediaFileValidation.validateFile(source, originalName, mimeType, file.size);
      if (!inspected.valid || inspected.detectedMime !== mimeType) bad('attachment content');
      const scan = await this.scanner.scanFile(source, file.size);
      if (scan.status === 'INFECTED') throw new BadRequestException('The attachment failed malware verification.');
      if (scan.status !== 'CLEAN') throw new ServiceUnavailableException('Attachment scanning is unavailable.');
      const saved = await this.storage.writeStream(storageKey, Readable.from([file.buffer]));
      if (saved.sha256 !== scan.scannedSha256 || saved.bytesWritten !== file.size) bad('attachment checksum');
      return { originalName, storedName, storageKey, mimeType, mediaType: mimeType === 'application/pdf' ? 'DOCUMENT' as const : 'IMAGE' as const,
        fileSizeBytes: BigInt(file.size), visibility: 'PRIVATE' as const, scanStatus: 'CLEAN' as const,
        checksumSha256: saved.sha256, uploadedById: actor };
    } catch (error) {
      await this.storage.delete(storageKey);
      throw error;
    } finally { await this.storage.delete(spool); }
  }

  discard(key: string) { return this.storage.delete(key); }

  async evidence(tx: Tx, ids: unknown, actor: string | undefined, documentId: string) {
    if (ids === undefined) return [];
    if (!actor || !Array.isArray(ids) || ids.length > 6) bad('evidence attachments');
    const selected = ids.map(idText);
    const found = await tx.media.findMany({ where: { id: { in: selected }, uploadedById: actor, visibility: 'PRIVATE',
      status: 'ACTIVE', scanStatus: 'CLEAN', deletedAt: null, storageKey: { startsWith: 'commercial/evidence/' + documentId + '/' } },
      select: { id: true, originalName: true, checksumSha256: true }, orderBy: { id: 'asc' } });
    if (found.length !== selected.length) bad('evidence attachments');
    return found;
  }

  async download(media: Media, expectedHash?: string | null) {
    if (!media.storageKey.startsWith('commercial/') || media.visibility !== 'PRIVATE' || media.status !== 'ACTIVE' ||
      media.scanStatus !== 'CLEAN' || media.deletedAt || media.storageProvider !== 'LOCAL' ||
      media.fileSizeBytes > BigInt(maxCommercialUpload) || !media.checksumSha256 ||
      (expectedHash !== undefined && expectedHash !== media.checksumSha256))
      throw new NotFoundException('Verified attachment is unavailable.');
    let bytes: Buffer;
    try { bytes = await readFile(this.storage.resolveSafePath(media.storageKey)); }
    catch { throw new NotFoundException('Verified attachment is unavailable.'); }
    if (hash(bytes) !== media.checksumSha256) throw new NotFoundException('Verified attachment is unavailable.');
    return new StreamableFile(bytes, { type: media.mimeType,
      disposition: 'attachment; filename="' + media.originalName.replace(/[^A-Za-z0-9_. -]/g, '_') + '"' });
  }
}
