import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { AuditAction, CatalogMediaPurpose, MediaScanStatus, MediaStatus } from '../../../generated/prisma/enums';
import type { CatalogActor } from './catalog-access.service';
import { CatalogMediaOwnerAccessService, mediaOwnerFields, type MediaOwner } from './catalog-media-owner-access.service';
import { CatalogPersistenceService, catalogPage } from './catalog-persistence.service';
import type { MediaQueryDto } from '../dto/catalog-media.dto';

const include = { media: true } satisfies Prisma.CatalogMediaAttachmentInclude;
export type Attachment = Prisma.CatalogMediaAttachmentGetPayload<{ include: typeof include }>;
export const singleton = new Set<CatalogMediaPurpose>([
  CatalogMediaPurpose.BANNER, CatalogMediaPurpose.BROCHURE, CatalogMediaPurpose.SAMPLE_CERTIFICATE,
]);

export function mediaMetadata(row: Attachment) {
  const { media } = row;
  return {
    id: row.id, purpose: row.purpose, replacesId: row.replacesId, displayOrder: row.displayOrder,
    createdAt: row.createdAt, updatedAt: row.updatedAt, deletedAt: row.deletedAt,
    originalName: media.originalName, mimeType: media.mimeType, fileSizeBytes: Number(media.fileSizeBytes),
    scanStatus: media.scanStatus, isCurrent: row.isCurrent && !row.deletedAt,
    ready: row.isCurrent && media.scanStatus === MediaScanStatus.CLEAN &&
      media.status === MediaStatus.ACTIVE && !media.deletedAt,
  };
}

@Injectable()
export class CatalogMediaRecordsService {
  constructor(private readonly db: CatalogPersistenceService, private readonly owners: CatalogMediaOwnerAccessService) {}

  require(tx: Prisma.TransactionClient, owner: MediaOwner, id: string, historical = false) {
    return tx.catalogMediaAttachment.findFirst({ where: {
      ...mediaOwnerFields(owner), id, deletedAt: historical ? undefined : null,
    }, include }).then(row => {
      if (!row) throw new NotFoundException('Catalog attachment not found.');
      return row;
    });
  }

  list(owner: MediaOwner, actor: CatalogActor, query: MediaQueryDto, historical: boolean) {
    return this.db.read(async tx => {
      const parent = await this.owners.resolve(tx, owner, actor, { historical });
      const where: Prisma.CatalogMediaAttachmentWhereInput = {
        ...mediaOwnerFields(owner),
        deletedAt: parent.archived ? undefined : historical ? { not: null } : null,
        media: query.search ? { originalName: { contains: query.search } } : undefined,
      };
      const rows = await tx.catalogMediaAttachment.findMany({
        where, include, skip: (query.page - 1) * query.limit, take: query.limit,
        orderBy: [query.sortBy === 'originalName' ? { media: { originalName: query.sortOrder } } : { [query.sortBy]: query.sortOrder }, { createdAt: 'desc' }, { id: 'asc' }],
      });
      return catalogPage(rows.map(mediaMetadata), await tx.catalogMediaAttachment.count({ where }), query);
    });
  }

  find(owner: MediaOwner, id: string, actor: CatalogActor, historical: boolean) {
    return this.db.read(async tx => {
      await this.owners.resolve(tx, owner, actor, { historical });
      return this.require(tx, owner, id, historical);
    });
  }

  async checkSlot(tx: Prisma.TransactionClient, owner: MediaOwner, purpose: CatalogMediaPurpose, replacing?: string) {
    if (!singleton.has(purpose)) return;
    const existing = await tx.catalogMediaAttachment.findFirst({
      where: { ...mediaOwnerFields(owner), purpose, isCurrent: true, deletedAt: null, id: replacing ? { not: replacing } : undefined },
      select: { id: true },
    });
    if (existing) throw new ConflictException('This attachment slot already has a current file.');
  }

  async activate(tx: Prisma.TransactionClient, owner: MediaOwner, row: Attachment, actor: CatalogActor) {
    await this.checkSlot(tx, owner, row.purpose, row.replacesId ?? undefined);
    if (row.replacesId) {
      const previous = await this.require(tx, owner, row.replacesId, true);
      if (!previous.isCurrent || previous.deletedAt || previous.purpose !== row.purpose)
        throw new ConflictException('The previous attachment has changed.');
      await this.archive(tx, previous, actor);
    }
    return tx.catalogMediaAttachment.update({
      where: { id: row.id }, data: { isCurrent: true, updatedById: actor.sub }, include,
    });
  }

  async archive(tx: Prisma.TransactionClient, row: Attachment, actor: CatalogActor) {
    const next = await tx.catalogMediaAttachment.update({
      where: { id: row.id }, data: { deletedAt: new Date(), deletedById: actor.sub, updatedById: actor.sub }, include,
    });
    await this.history(tx, actor, AuditAction.DELETE, row, next);
    return next;
  }

  history(tx: Prisma.TransactionClient, actor: CatalogActor, action: AuditAction, prior: Attachment | undefined, next: Attachment) {
    return this.db.history(tx, actor, action, 'CATALOG_MEDIA', next.id,
      prior ? mediaMetadata(prior) : undefined, mediaMetadata(next));
  }
}
