import { ConflictException, Injectable, NotFoundException, StreamableFile } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { CommercialDocument, Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import type { Tx } from '../../settings/services/settings-store.service';
import { LocalStorageProvider } from '../../tasks/storage/local-storage.provider';
import { CommercialPdfService } from './commercial-pdf.service';
import type { CommercialType } from '../utils/document-template-config.util';
import { DocumentTemplatesService } from './document-templates.service';
import { record, string } from '../utils/document-projection.util';

export const hash = (value: Buffer | string) => createHash('sha256').update(value).digest('hex');
export const documentStatus = { id: true, state: true, provenance: true, attempts: true, renderedAt: true, sha256: true,
  templateVersion: { select: { templateId: true, version: true } } } as const;

export function pdfFile(bytes: Uint8Array, filename: string, inline = false) {
  return new StreamableFile(Buffer.from(bytes), { type: 'application/pdf',
    disposition: (inline ? 'inline' : 'attachment') + '; filename="' + filename.replace(/[^A-Za-z0-9_.-]/g, '-') + '.pdf"' });
}

@Injectable()
export class IssuedDocumentsService {
  constructor(private readonly db: PrismaService, private readonly templates: DocumentTemplatesService,
    private readonly pdf: CommercialPdfService, private readonly storage: LocalStorageProvider) {}

  async branding(tx: Tx) {
    const profile = await tx.organizationProfile.findUnique({ where: { id: 1 },
      include: { logo: { include: { media: true } } } });
    const media = profile?.logo?.media;
    if (!media || media.deletedAt || media.status !== 'ACTIVE' || media.visibility !== 'PRIVATE' ||
        media.scanStatus !== 'CLEAN' || media.storageProvider !== 'LOCAL' || media.fileSizeBytes > 5242880n ||
        !media.storageKey.startsWith('organization/logo/') || !/^image\/(png|jpeg|webp)$/.test(media.mimeType)) return null;
    try {
      const bytes = await readFile(this.storage.resolveSafePath(media.storageKey));
      return BigInt(bytes.length) === media.fileSizeBytes && hash(bytes) === media.checksumSha256 ?
        'data:' + media.mimeType + ';base64,' + bytes.toString('base64') : null;
    } catch { return null; }
  }

  async queue(tx: Tx, type: CommercialType, revisionId: string, snapshot: Prisma.InputJsonValue,
    templateId?: unknown, materialize = false) {
    const version = await this.templates.select(tx, type, templateId);
    const logo = materialize ? null : await this.branding(tx);
    const relation = type === 'QUOTATION' ? { quotationRevisionId: revisionId } :
      type === 'PROPOSAL' ? { proposalRevisionId: revisionId } : { changeOrderRevisionId: revisionId };
    return tx.commercialDocument.create({ data: { ...relation, documentType: type,
      templateVersionId: version.id, snapshot: { content: snapshot, logo }, provenance: materialize ? 'MATERIALIZED' : 'AT_ISSUE' },
      select: documentStatus });
  }

  async render(id: string) {
    const now = new Date(), leaseId = randomBytes(16).toString('hex');
    const claimed = await this.db.commercialDocument.updateMany({
      where: { id, OR: [{ state: { in: ['PENDING', 'FAILED'] } }, { state: 'RENDERING', leaseUntil: { lt: now } }] },
      data: { state: 'RENDERING', attempts: { increment: 1 }, leaseId, leaseUntil: new Date(now.getTime() + 90000) },
    });
    if (claimed.count) {
      try {
        const doc = await this.db.commercialDocument.findUniqueOrThrow({ where: { id, leaseId },
          include: { templateVersion: true } });
        const snapshot = record(doc.snapshot);
        const bytes = await this.pdf.render(doc.documentType as CommercialType, snapshot.content,
          doc.templateVersion.configuration, false, string(snapshot.logo) || null);
        await this.db.commercialDocument.updateMany({ where: { id, leaseId, state: 'RENDERING' }, data: {
          state: 'READY', pdfBytes: Uint8Array.from(bytes), sha256: hash(bytes), renderedAt: new Date(), leaseId: null, leaseUntil: null,
        } });
      } catch {
        await this.db.commercialDocument.updateMany({ where: { id, leaseId, state: 'RENDERING' },
          data: { state: 'FAILED', leaseId: null, leaseUntil: null } });
      }
    }
    return this.db.commercialDocument.findUniqueOrThrow({ where: { id }, select: documentStatus });
  }

  async draft(type: CommercialType, snapshot: unknown, layout: unknown, logo: string | null) {
    return pdfFile(await this.pdf.render(type, snapshot, layout, true, logo), type.toLowerCase() + '-draft', true);
  }

  file(doc: Pick<CommercialDocument, 'state' | 'pdfBytes' | 'sha256' | 'snapshot'>, inline = false) {
    if (doc.state !== 'READY' || !doc.pdfBytes || !doc.sha256)
      throw new ConflictException('This document is not available. Check rendering status.');
    if (hash(Buffer.from(doc.pdfBytes)) !== doc.sha256) throw new NotFoundException('Verified document bytes are unavailable.');
    const v = record(record(doc.snapshot).content);
    return pdfFile(doc.pdfBytes, [string(v.number), string(v.revisionLabel)].filter(Boolean).join('-') || 'document', inline);
  }
}
