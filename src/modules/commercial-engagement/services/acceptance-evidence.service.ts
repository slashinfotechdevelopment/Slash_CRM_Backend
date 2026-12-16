import { ConflictException, NotFoundException } from '@nestjs/common';
import { list, record, string } from '../../commercial-documents/utils/document-projection.util';
import { CommercialMediaService, type Upload } from '../../commercial-documents/services/commercial-media.service';
import { commercialPermissions as p } from '../../commercial-documents/constants/document-permissions.constants';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { DocumentLinksService } from './document-links.service';
import { Injectable } from '@nestjs/common';

@Injectable()
export class AcceptanceEvidenceService {
  constructor(
    private readonly links: DocumentLinksService,
    private readonly txs: QuotationTransactionsService,
    private readonly media: CommercialMediaService,
  ) {}

  async upload(actor: Actor, id: string, file: Upload | undefined) {
    const check = (lock: boolean) => async (tx: Tx) => {
      const doc = await this.links.internal(tx, actor, id, p.accept, lock);
      if (!doc.quotationRevisionId && !doc.changeOrderRevisionId) throw new NotFoundException('Issued commercial agreement not found.');
      this.links.eligible(doc);
      if (doc.changeOrderRevisionId ? await tx.changeOrderAcceptance.findUnique({ where: { revisionId: doc.changeOrderRevisionId } }) :
          await tx.quotationAcceptance.findUnique({ where: { documentId: doc.id }, select: { id: true } }))
        throw new ConflictException('This acceptance evidence is frozen.');
      return doc;
    };
    const prior = await this.txs.db.$transaction(check(false));
    const staged = await this.media.prepare(file, 'commercial/evidence/' + prior.id + '/', actor.sub);
    try {
      return await this.txs.write(async tx => {
        await check(true)(tx);
        if (await tx.media.count({ where: { uploadedById: actor.sub, storageKey: { startsWith: 'commercial/evidence/' + prior.id + '/' } } }) >= 6)
          throw new ConflictException('At most six evidence attachments may be staged.');
        const asset = await tx.media.create({ data: staged, select: { id: true, originalName: true } });
        await tx.auditLog.create({ data: { module: 'quotations', actorUserId: actor.sub, entityType: 'AcceptanceAttachment',
          entityId: asset.id, action: 'CREATE', newValues: { documentId: prior.id } } });
        return asset;
      });
    } catch (error) { await this.media.discard(staged.storageKey); throw error; }
  }

  async download(actor: Actor, id: string, attachment: string) {
    const row = await this.txs.db.$transaction(async tx => {
      const doc = await this.links.internal(tx, actor, id, p.acceptance);
      if (doc.changeOrderRevisionId) {
        await this.links.internal(tx, actor, id, p.accept);
        const change = await tx.changeOrderAcceptance.findUnique({ where: { revisionId: doc.changeOrderRevisionId } });
        const selected = list(record(record(change?.snapshot).confirmation).evidence).map(record)
          .find(item => item.id === idText(attachment));
        const checksum = string(selected?.checksumSha256);
        const media = checksum ? await tx.media.findUnique({ where: { id: attachment } }) : null;
        return media ? { media, checksum } : null;
      }
      const accepted = await tx.quotationAcceptance.findUnique({ where: { documentId: id },
        select: { attachments: { where: { mediaId: idText(attachment) }, include: { media: true } } } });
      return accepted?.attachments[0];
    });
    if (!row) throw new NotFoundException('Attachment not found.');
    return this.media.download(row.media, 'checksum' in row ? row.checksum as string : undefined);
  }
}
