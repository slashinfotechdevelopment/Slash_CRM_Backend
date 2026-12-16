import { ConflictException, HttpException, Injectable, StreamableFile } from '@nestjs/common';
import { AuditAction, CatalogMediaPurpose, MediaScanStatus, MediaStatus } from '../../../generated/prisma/enums';
import { catalogPermissions as p, type CatalogActor } from './catalog-access.service';
import { CatalogMediaFilesService, type CatalogUpload } from './catalog-media-files.service';
import { CatalogMediaOwnerAccessService, mediaOwnerFields, type MediaOwner } from './catalog-media-owner-access.service';
import { CatalogMediaRecordsService, mediaMetadata } from './catalog-media-records.service';
import { CatalogPersistenceService } from './catalog-persistence.service';
import type { MediaQueryDto } from '../dto/catalog-media.dto';

@Injectable()
export class CatalogMediaService {
  constructor(
    private readonly db: CatalogPersistenceService,
    private readonly ownerAccess: CatalogMediaOwnerAccessService,
    private readonly files: CatalogMediaFilesService,
    private readonly records: CatalogMediaRecordsService,
  ) {}

  authorizeUpload(owner: MediaOwner, purpose: CatalogMediaPurpose, actor: CatalogActor) {
    return this.db.read(async tx => {
      const parent = await this.ownerAccess.resolve(tx, owner, actor, { write: true });
      this.ownerAccess.validatePurpose(owner, parent.type, purpose);
    });
  }

  list(owner: MediaOwner, actor: CatalogActor, query: MediaQueryDto, historical: boolean) {
    return this.records.list(owner, actor, query, historical);
  }

  async detail(owner: MediaOwner, id: string, actor: CatalogActor, historical: boolean) {
    return mediaMetadata(await this.records.find(owner, id, actor, historical));
  }

  async upload(owner: MediaOwner, purpose: CatalogMediaPurpose, file: CatalogUpload | undefined, actor: CatalogActor, replacesId?: string) {
    // The upload guard validates the owner before the multipart parser accepts bytes.
    const data = await this.files.stage(file, purpose, owner.offeringId);
    try {
      return await this.db.write(async tx => {
        const parent = await this.ownerAccess.resolve(tx, owner, actor, { write: true });
        this.ownerAccess.validatePurpose(owner, parent.type, purpose);
        if (replacesId) {
          const prior = await this.records.require(tx, owner, replacesId);
          if (prior.purpose !== purpose || !prior.isCurrent)
            throw new ConflictException('Replacement must match the current attachment type.');
        }
        await this.records.checkSlot(tx, owner, purpose, replacesId);
        let row = await tx.catalogMediaAttachment.create({
          data: {
            ...mediaOwnerFields(owner), purpose, replacesId, createdById: actor.sub,
            mediaId: (await tx.media.create({
              data: { ...data, uploadedById: actor.sub, visibility: 'PRIVATE', storageProvider: 'LOCAL' },
              select: { id: true },
            })).id,
          },
          include: { media: true },
        });
        if (data.scanStatus === MediaScanStatus.CLEAN)
          row = await this.records.activate(tx, owner, row, actor);
        await this.records.history(tx, actor, AuditAction.CREATE, undefined, row);
        return mediaMetadata(row);
      });
    } catch (error) {
      // If commit outcome is uncertain, keep the file until reconciliation proves it is unreferenced.
      try {
        const persisted = await this.db.read(tx => tx.media.findFirst({
          where: { storageKey: data.storageKey }, select: { id: true },
        }));
        if (!persisted) await this.files.removeUncommitted(data.storageKey);
      } catch { /* The private orphan sweep owns this fallback. */ }
      throw error;
    }
  }

  async refreshScan(owner: MediaOwner, id: string, actor: CatalogActor) {
    const initial = await this.db.read(async tx => {
      await this.ownerAccess.resolve(tx, owner, actor, { write: true });
      return this.records.require(tx, owner, id);
    });
    if ([MediaScanStatus.INFECTED, MediaScanStatus.CLEAN].some(status => status === initial.media.scanStatus))
      return mediaMetadata(initial);
    const scan = await this.files.scan(initial.media.storageKey, Number(initial.media.fileSizeBytes));
    return this.db.write(async tx => {
      await this.ownerAccess.resolve(tx, owner, actor, { write: true });
      const before = await this.records.require(tx, owner, id);
      if (before.media.scanStatus === MediaScanStatus.CLEAN ||
          before.media.scanStatus === MediaScanStatus.INFECTED) return mediaMetadata(before);
      const status = scan.scannedSha256 === before.media.checksumSha256 ? scan.status : MediaScanStatus.FAILED;
      const media = await tx.media.update({ where: { id: before.mediaId }, data: { scanStatus: status } });
      let row = { ...before, media };
      if (status === MediaScanStatus.CLEAN) row = await this.records.activate(tx, owner, row, actor);
      await this.records.history(tx, actor, AuditAction.UPDATE, before, row);
      return mediaMetadata(row);
    });
  }

  transition(owner: MediaOwner, id: string, actor: CatalogActor, restore: boolean) {
    return this.db.write(async tx => {
      await this.ownerAccess.resolve(tx, owner, actor, { write: true, extra: restore ? p.restore : p.archive });
      const row = await this.records.require(tx, owner, id, restore);
      if (!restore) return mediaMetadata(await this.records.archive(tx, row, actor));
      if (!row.deletedAt || row.media.scanStatus !== MediaScanStatus.CLEAN || row.media.status !== MediaStatus.ACTIVE ||
          row.media.deletedAt || row.media.storageProvider !== 'LOCAL')
        throw new ConflictException('Only archived attachments with a verified file can be restored.');
      await this.files.read(row.media.storageKey, row.media.checksumSha256).then(stream => stream.destroy());
      await this.records.checkSlot(tx, owner, row.purpose);
      const next = await tx.catalogMediaAttachment.update({
        where: { id }, data: { deletedAt: null, deletedById: null, updatedById: actor.sub, isCurrent: true },
        include: { media: true },
      });
      await this.records.history(tx, actor, AuditAction.RESTORE, row, next);
      return mediaMetadata(next);
    });
  }

  async content(owner: MediaOwner, id: string, actor: CatalogActor, historical: boolean, preview: boolean) {
    const row = await this.records.find(owner, id, actor, historical);
    const { media } = row;
    if (!mediaMetadata(row).ready || media.storageProvider !== 'LOCAL' || media.visibility !== 'PRIVATE')
      throw new HttpException('The attachment has not cleared file verification.', 423);
    const stream = await this.files.read(media.storageKey, media.checksumSha256);
    const inline = preview && ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(media.mimeType);
    const filename = encodeURIComponent(media.originalName).replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16));
    return new StreamableFile(stream, {
      type: media.mimeType,
      length: Number(media.fileSizeBytes),
      disposition: (inline ? 'inline' : 'attachment') + "; filename*=UTF-8''" + filename,
    });
  }
}
