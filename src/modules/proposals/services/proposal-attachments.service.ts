import { ConflictException, NotFoundException } from '@nestjs/common';
import { CommercialMediaService, type Upload } from '../../commercial-documents/services/commercial-media.service';
import { commercialPermissions as p } from '../../commercial-documents/constants/document-permissions.constants';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { ProposalAccessService } from './proposal-access.service';
import { Injectable } from '@nestjs/common';

@Injectable()
export class ProposalAttachmentsService {
  constructor(
    private readonly scope: ProposalAccessService,
    private readonly txs: QuotationTransactionsService,
    private readonly media: CommercialMediaService,
  ) {}

  private async draft(tx: Tx, actor: Actor, id: string, lock: boolean) {
    const owner = await this.scope.row(tx, actor, idText(id), p.proposalEdit, lock);
    const row = await tx.proposalRevision.findFirst({ where: { proposalId: owner.id, current: true, status: 'DRAFT' } });
    if (!row) throw new ConflictException('Only a current draft can receive attachments.');
    return row;
  }

  async upload(actor: Actor, id: string, file: Upload | undefined) {
    const prior = await this.txs.db.$transaction(tx => this.draft(tx, actor, id, false));
    const staged = await this.media.prepare(file, 'commercial/proposal/' + prior.id + '/', actor.sub);
    try {
      return await this.txs.write(async tx => {
        const row = await this.draft(tx, actor, id, true);
        if (row.id !== prior.id) throw new ConflictException('The proposal draft changed.');
        if (await tx.commercialAttachment.count({ where: { proposalRevisionId: row.id } }) >= 10)
          throw new ConflictException('The proposal attachment limit is ten.');
        const attachment = await tx.commercialAttachment.create({
          data: { proposalRevision: { connect: { id: row.id } }, media: { create: staged } },
          select: { id: true, media: { select: { originalName: true, scanStatus: true } } }
        });
        await tx.auditLog.create({
          data: {
            module: 'proposals', actorUserId: actor.sub, entityType: 'ProposalAttachment',
            entityId: attachment.id, action: 'CREATE', newValues: { proposalId: id, revision: row.revision }
          }
        });
        return attachment;
      });
    } catch (error) {
      await this.media.discard(staged.storageKey);
      throw error;
    }
  }

  async download(actor: Actor, id: string, attachment: string) {
    const row = await this.txs.db.$transaction(async tx => {
      await this.scope.row(tx, actor, idText(id), p.download);
      return tx.commercialAttachment.findFirst({
        where: { id: idText(attachment), proposalRevision: { proposalId: id } },
        include: { media: true }
      });
    });
    if (!row) throw new NotFoundException('Attachment not found.');
    return this.media.download(row.media);
  }
}
