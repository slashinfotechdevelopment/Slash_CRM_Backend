import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { CommercialMediaService, type Upload } from '../../commercial-documents/services/commercial-media.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { batchOpen, TrainingAccessService, trainingHistory } from './training-access.service';
import { trainingPermissions as p } from '../constants/training-permissions.constants';
import { Injectable } from '@nestjs/common';

const publicMedia = { originalName: true, scanStatus: true, checksumSha256: true, createdAt: true } satisfies Prisma.MediaSelect;

@Injectable()
export class TrainingDocumentsService {
  constructor(
    private readonly access: TrainingAccessService,
    private readonly txs: QuotationTransactionsService,
    private readonly media: CommercialMediaService,
  ) {}

  list(actor: Actor, batchId: string) {
    return this.txs.db.$transaction(async tx => {
      await this.access.batch(tx, actor, idText(batchId));
      return tx.trainingDocument.findMany({ where: { batchId, media: { scanStatus: 'CLEAN', status: 'ACTIVE',
        deletedAt: null, visibility: 'PRIVATE' } }, include: { media: { select: publicMedia } },
        orderBy: { createdAt: 'desc' } });
    });
  }

  async upload(actor: Actor, raw: string, input: string | undefined, file: Upload | undefined) {
    const batchId = idText(raw), submissionId = input ? idText(input) : null;
    await this.txs.db.$transaction(tx => this.validate(tx, actor, batchId, submissionId, false));
    const prepared = await this.media.prepare(file, 'commercial/training/' + batchId + '/', actor.sub);
    try {
      return await this.txs.write(async tx => {
        await this.validate(tx, actor, batchId, submissionId, true);
        if (await tx.trainingDocument.count({ where: { batchId } }) >= 250)
          throw new ConflictException('This batch has reached its document limit.');
        const row = await tx.trainingDocument.create({ data: { batch: { connect: { id: batchId } },
          submission: submissionId ? { connect: { id: submissionId } } : undefined,
          creator: { connect: { id: actor.sub } }, label: prepared.originalName.slice(0, 180),
          media: { create: prepared } }, include: { media: { select: publicMedia } } });
        await trainingHistory(tx, actor, batchId, 'DOCUMENT_ADDED', { documentId: row.id, submissionId });
        return row;
      });
    } catch (error) {
      await this.media.discard(prepared.storageKey);
      throw error;
    }
  }

  async download(actor: Actor, batchId: string, id: string) {
    const row = await this.txs.db.$transaction(async tx => {
      await this.access.batch(tx, actor, idText(batchId));
      return tx.trainingDocument.findFirst({ where: { batchId, id: idText(id) }, include: { media: true } });
    });
    if (!row) throw new NotFoundException('Batch document is unavailable.');
    return this.media.download(row.media);
  }

  private async validate(tx: Tx, actor: Actor, batchId: string, submissionId: string | null, lock: boolean) {
    batchOpen(await this.access.batch(tx, actor, batchId, p.documents, lock));
    if (submissionId) {
      const row = await tx.trainingSubmission.findUnique({ where: { id_batchId: { id: submissionId, batchId } },
        include: { placement: { select: { enrollment: { select: { completedOn: true } } } } } });
      if (!row || !['PENDING', 'REVISION_REQUESTED'].includes(row.status) || row.placement.enrollment.completedOn)
        throw new ConflictException('Choose editable submission evidence.');
    }
  }
}
