import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { checkVersion, choice, nullableText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { executionAudit } from '../repositories/execution-audit.repository';
import { executionPermissions as p } from '../constants/execution-permissions.constants';
import { ensureOpen, ProjectAccessService } from './project-access.service';
import { optionalDay, optionalId } from '../utils/project-input.util';

@Injectable()
export class ProjectDeliverablesService {
  constructor(private readonly access: ProjectAccessService, private readonly txs: QuotationTransactionsService) {}

  async record(tx: Tx, projectId: string, id: string) {
    const row = await tx.projectDeliverable.findUnique({ where: { id_projectId: { id, projectId } } });
    if (!row) throw new NotFoundException('Deliverable not found.');
    return row;
  }

  save(actor: Actor, projectId: string, input: unknown, id?: string) {
    const body = object(input, ['title', 'description', 'plannedOn', 'responsibleId', 'milestoneId', 'required', 'version']);
    const responsibleId = optionalId(body.responsibleId), milestoneId = optionalId(body.milestoneId);
    if (body.required !== undefined && typeof body.required !== 'boolean')
      throw new ConflictException('Deliverable required must be a boolean.');
    return this.txs.write(async tx => {
      const project = await this.access.row(tx, actor, projectId, p.deliverables, true);
      ensureOpen(project);
      if (responsibleId) await this.access.employee(tx, project.departmentId, responsibleId);
      if (milestoneId) {
        const milestone = await this.access.milestone(tx, projectId, milestoneId);
        if (body.required !== false && milestone.status === 'COMPLETED')
          throw new ConflictException('Reopen this milestone before adding a required deliverable.');
      }
      const data = { title: requiredText(body.title, 'deliverable title', 160), responsibleId, milestoneId,
        description: nullableText(body.description, 'description', 12000), required: body.required !== false,
        plannedOn: optionalDay(body.plannedOn, 'planned delivery') };
      let row;
      if (id) {
        const current = await this.record(tx, projectId, id);
        checkVersion(body.version, current.version);
        if (current.status !== 'DRAFT') throw new ConflictException('Only draft deliverables can change their definition.');
        row = await tx.projectDeliverable.update({ where: { id }, data: { ...data, version: { increment: 1 } } });
      } else row = await tx.projectDeliverable.create({ data: { ...data, projectId } });
      await executionAudit(tx, actor, 'ProjectDeliverable', projectId, id ? 'UPDATE' : 'CREATE', { id: row.id, version: row.version });
      return row;
    });
  }

  submit(actor: Actor, projectId: string, id: string, input: unknown) {
    const body = object(input, ['version', 'evidence']);
    const evidence = requiredText(body.evidence, 'completion evidence', 15000);
    return this.txs.write(async tx => {
      ensureOpen(await this.access.row(tx, actor, projectId, p.deliverables, true));
      const row = await this.record(tx, projectId, id);
      checkVersion(body.version, row.version);
      if (!['DRAFT', 'REJECTED'].includes(row.status)) throw new ConflictException('This deliverable cannot receive a new revision.');
      const previous = await tx.projectDeliverableRevision.aggregate({ where: { deliverableId: id }, _max: { revision: true } });
      const revision = await tx.projectDeliverableRevision.create({ data: {
        deliverableId: id, revision: (previous._max.revision ?? 0) + 1, evidence, submittedById: actor.sub,
      } });
      await tx.projectDeliverable.update({ where: { id }, data: { status: 'SUBMITTED', version: { increment: 1 } } });
      await executionAudit(tx, actor, 'ProjectDeliverable', projectId, 'UPDATE', { id, revision: revision.revision, status: 'SUBMITTED' });
      return revision;
    });
  }

  review(actor: Actor, projectId: string, id: string, input: unknown) {
    const body = object(input, ['version', 'status', 'notes']);
    const status = choice(body.status, ['APPROVED', 'REJECTED'], 'review status');
    const notes = status === 'REJECTED' ? requiredText(body.notes, 'review notes', 3000) : nullableText(body.notes, 'review notes', 3000);
    return this.txs.write(async tx => {
      ensureOpen(await this.access.row(tx, actor, projectId, p.reviewDeliverables, true));
      const row = await this.record(tx, projectId, id);
      checkVersion(body.version, row.version);
      if (row.status !== 'SUBMITTED') throw new ConflictException('Only submitted deliverables can be reviewed.');
      const revision = await tx.projectDeliverableRevision.findFirstOrThrow({ where: { deliverableId: id, status: 'SUBMITTED' },
        orderBy: { revision: 'desc' } });
      if (revision.submittedById === actor.sub) throw new ConflictException('Another authorized employee must review this deliverable.');
      const reviewed = await tx.projectDeliverableRevision.update({ where: { id: revision.id },
        data: { status, notes, reviewedById: actor.sub, reviewedAt: new Date() } });
      await tx.projectDeliverable.update({ where: { id }, data: { status, version: { increment: 1 } } });
      await executionAudit(tx, actor, 'ProjectDeliverable', projectId, 'UPDATE', { id, revision: revision.revision, status });
      return reviewed;
    });
  }
}
