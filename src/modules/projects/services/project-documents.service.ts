import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { CommercialMediaService, type Upload } from '../../commercial-documents/services/commercial-media.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { executionAudit } from '../repositories/execution-audit.repository';
import { executionPermissions as p } from '../constants/execution-permissions.constants';
import { ensureOpen, ProjectAccessService } from './project-access.service';
import { ProjectDeliverablesService } from './project-deliverables.service';
import { Injectable } from '@nestjs/common';

const publicMedia = { originalName: true, scanStatus: true, checksumSha256: true, createdAt: true } satisfies Prisma.MediaSelect;

@Injectable()
export class ProjectDocumentsService {
  constructor(
    private readonly access: ProjectAccessService,
    private readonly txs: QuotationTransactionsService,
    private readonly media: CommercialMediaService,
    private readonly deliverables: ProjectDeliverablesService,
  ) {}

  list(actor: Actor, id: string) {
    return this.txs.db.$transaction(async tx => {
      await this.access.row(tx, actor, idText(id));
      return tx.projectDocument.findMany({ where: { projectId: id, expenseId: null, media: { scanStatus: 'CLEAN',
        status: 'ACTIVE', deletedAt: null, visibility: 'PRIVATE' } }, include: { media: { select: publicMedia } } });
    });
  }

  async download(actor: Actor, id: string, doc: string) {
    const row = await this.txs.db.$transaction(async tx => {
      await this.access.row(tx, actor, idText(id));
      const row = await tx.projectDocument.findFirst({ where: { projectId: id, id: idText(doc) }, include: { media: true } });
      if (row?.expenseId) await this.access.row(tx, actor, id, p.costing);
      return row;
    });
    if (!row) throw new NotFoundException('Project document not found.');
    return this.media.download(row.media);
  }

  async store(actor: Actor, id: string, deliverable: string | null, file: Upload | undefined, expense?: string) {
    await this.txs.db.$transaction(tx => this.validate(tx, actor, id, deliverable, false, expense));
    const prepared = await this.media.prepare(file, 'commercial/project/' + id + '/', actor.sub);
    try {
      return await this.txs.write(async tx => {
        await this.validate(tx, actor, id, deliverable, true, expense);
        if (await tx.projectDocument.count({ where: { projectId: id } }) >= 60)
          throw new ConflictException('This Project has reached its attachment limit.');
        const row = await tx.projectDocument.create({ data: { project: { connect: { id } },
          deliverable: deliverable ? { connect: { id: deliverable } } : undefined,
          expense: expense ? { connect: { id: expense } } : undefined, media: { create: prepared } },
          include: { media: { select: publicMedia } } });
        await executionAudit(tx, actor, expense ? 'ProjectExpenseDocument' : 'ProjectDocument', id, 'CREATE',
          { id: row.id, deliverable, expense: expense ?? null });
        return row;
      });
    } catch (error) {
      await this.media.discard(prepared.storageKey);
      throw error;
    }
  }

  private async validate(tx: Tx, actor: Actor, id: string, deliverable: string | null, lock: boolean, expense?: string) {
    ensureOpen(await this.access.row(tx, actor, id, expense ? p.expenses : p.documents, lock));
    if (expense) {
      await this.access.row(tx, actor, id, p.costing);
      if (!await tx.projectExpense.findUnique({ where: { id_projectId: { id: expense, projectId: id } }, select: { id: true } }))
        throw new NotFoundException('Project expense not found.');
    }
    if (deliverable) {
      await this.access.row(tx, actor, id, p.deliverables);
      const row = await this.deliverables.record(tx, id, deliverable);
      if (!['DRAFT', 'REJECTED'].includes(row.status))
        throw new ConflictException('Only draft or rejected deliverables can receive attachments.');
    }
  }
}
