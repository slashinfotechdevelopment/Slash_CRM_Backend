import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { CatalogAccessService, catalogPermissions } from '../../catalog/services/catalog-access.service';
import { active, ClientAccessService, departmentLabel, employeeFilter, userLabel } from '../../clients/services/client-access.service';
import { list, record, string } from '../../commercial-documents/utils/document-projection.util';
import { commercialPermissions } from '../../commercial-documents/constants/document-permissions.constants';
import { DealAccessService } from '../../deals/services/deal-access.service';
import { QuotationAccessService } from '../../quotations/services/quotation-access.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { choice, idText, nullableText, object, pageNumbers } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { TrainingAccessService } from './training-access.service';
import { trainingKinds, trainingPermissions as p } from '../constants/training-permissions.constants';

const batchLabel = { id: true, name: true, code: true, kind: true, status: true,
  plannedStart: true, plannedEnd: true } satisfies Prisma.TrainingBatchSelect;

@Injectable()
export class TrainingQueriesService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: TrainingAccessService,
    private readonly clients: ClientAccessService, private readonly deals: DealAccessService, private readonly quotes: QuotationAccessService,
    private readonly catalog: CatalogAccessService) {}

  history(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['page', 'limit']);
    const { page, size, skip } = pageNumbers(body.page, body.limit);
    return this.txs.db.$transaction(async tx => {
      await this.access.batch(tx, actor, id);
      const where = { module: 'execution', entityId: id, entityType: 'TrainingBatch' };
      const [items, total] = await Promise.all([
        tx.auditLog.findMany({ where, select: { id: true, actorUserId: true, createdAt: true, newValues: true },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip, take: size }),
        tx.auditLog.count({ where }),
      ]);
      return { items, total, page, limit: size };
    });
  }

  lookups(actor: Actor, input: unknown) {
    const body = object(input, ['type', 'kind', 'batchId', 'departmentId', 'search']);
    const type = choice(body.type, ['departments', 'employees', 'offerings', 'clients', 'deals', 'acceptances'], 'lookup type');
    const search = nullableText(body.search, 'lookup search', 120) || undefined;
    return this.txs.db.$transaction(async tx => {
      if (type === 'departments' || type === 'employees') {
        const batch = body.batchId ? await this.access.batch(tx, actor, idText(body.batchId)) : null;
        if (batch && !await this.access.can(tx, actor, batch.id, p.manage)) await this.access.batch(tx, actor, batch.id, p.work);
        const grant = batch ? null : await this.access.grant(tx, actor, p.create);
        const inScope = batch ? { in: [batch.departmentId] } : grant?.scopes.includes('ALL') ? undefined : { in: grant?.departmentIds ?? [] };
        if (type === 'departments') return tx.department.findMany({ where: { id: inScope, ...active,
          name: { contains: search } }, select: departmentLabel, take: 100, orderBy: { name: 'asc' } });
        const id = idText(body.departmentId);
        if (inScope && !inScope.in.includes(id)) return [];
        return tx.user.findMany({ where: { ...employeeFilter(id), authenticationRetiredAt: null, name: { contains: search } },
          select: userLabel, take: 100, orderBy: { name: 'asc' } });
      }
      if (type === 'offerings') {
        await this.access.grant(tx, actor, p.create);
        const kind = choice(body.kind, trainingKinds, 'offering kind');
        const grant = await this.catalog.resolve(tx, actor, catalogPermissions.select);
        return tx.serviceOffering.findMany({ where: { AND: [this.catalog.offeringWhere(grant),
          { type: kind, deletedAt: null, status: 'ACTIVE', title: { contains: search } }] },
          select: { id: true, code: true, title: true, departmentId: true,
            plans: { where: { status: 'ACTIVE', deletedAt: null },
              select: { id: true, title: true, mode: true, durationValue: true, durationUnit: true, financialType: true } } },
          take: 100, orderBy: { title: 'asc' } });
      }
      const batch = await this.access.batch(tx, actor, idText(body.batchId), p.enroll);
      const scope = this.clients.where(await this.clients.grant(tx, actor, 'clients.view'));
      const client = { AND: [active, scope] };
      if (type === 'clients') return tx.client.findMany({ where: { ...client, displayName: { contains: search } },
        select: { id: true, code: true, displayName: true }, take: 100, orderBy: { displayName: 'asc' } });
      if (type === 'deals') return tx.deal.findMany({ where: { AND: [this.deals.where(await this.deals.grant(tx, actor, 'deals.view')),
        { client, deletedAt: null, status: 'CONFIRMED', serviceOfferingId: batch.offeringId, offeringPlanId: batch.planId,
          quotationAcceptance: null, trainingRevenue: null, title: { contains: search } }] },
        select: { id: true, code: true, title: true }, orderBy: { title: 'asc' }, take: 100 });
      const quote = await this.quotes.grant(tx, actor, 'quotations.view');
      const accepted = await this.quotes.grant(tx, actor, commercialPermissions.acceptance);
      let dealScope: Prisma.DealWhereInput = { OR: [] };
      try {
        dealScope = this.deals.where(await this.deals.grant(tx, actor, 'deals.view'));
      } catch (error) {
        if (!(error instanceof ForbiddenException)) throw error;
      }
      const rows = await tx.quotationAcceptance.findMany({ where: { quotation: { AND: [this.quotes.where(quote),
        this.quotes.where(accepted), { client, number: { contains: search } }] },
        OR: [{ dealId: null }, { deal: { AND: [dealScope, { deletedAt: null, status: { not: 'CANCELLED' } }] } }] },
        select: { id: true, acceptedSnapshot: true, quotation: { select: { number: true } },
          revision: { select: { issuedSnapshot: true } }, trainingEnrollments: { select: { acceptanceLine: true } },
          projectAllocations: { select: { lineKey: true } } },
        orderBy: { confirmedAt: 'desc' }, take: 100 });
      return rows.flatMap(row => {
        const occupied = new Set([...row.trainingEnrollments.map(x => x.acceptanceLine), ...row.projectAllocations.map(x => x.lineKey)]);
        const eligible = new Set(list(record(row.revision.issuedSnapshot).items).map(record)
          .filter(item => record(item.item).offeringId === batch.offeringId && record(item.item).planId === batch.planId &&
            record(item.catalog).businessType === batch.kind).map(item => record(item.item).key));
        const lines = list(record(record(row.acceptedSnapshot).configuration).items).map(record)
          .filter(item => item.selected === true && eligible.has(item.key) && !occupied.has(string(item.key)))
          .map(item => ({ key: string(item.key), description: string(item.description) }));
        return lines.length ? [{ id: row.id, name: row.quotation.number, lines }] : [];
      });
    });
  }

  related(actor: Actor, entity: unknown, id: string) {
    const type = choice(entity, ['client', 'deal', 'quotation', 'employee'], 'related record type');
    return this.txs.db.$transaction(async tx => {
      const scope = await this.access.where(tx, actor);
      if (type === 'employee') {
        await this.employeeScope(tx, actor, id);
        return tx.trainingBatch.findMany({ where: { AND: [scope, { OR: [{ coordinatorId: id },
          { trainers: { some: { employeeId: id } } }] }] },
          select: batchLabel, orderBy: { plannedStart: 'desc' }, take: 30 });
      }
      if (type === 'client') await this.clients.parent(tx, actor, id);
      if (type === 'deal') await this.deals.row(tx, actor, id);
      if (type === 'quotation') await this.quotes.row(tx, actor, id);
      const enrollment = type === 'client' ? { clientId: id } : type === 'deal' ? { dealId: id } : { acceptance: { quotationId: id } };
      return tx.trainingBatch.findMany({ where: { AND: [scope, { placements: { some: { enrollment } } }] },
        select: { ...batchLabel, _count: { select: { placements: { where: { enrollment } } } } },
        orderBy: { plannedStart: 'desc' }, take: 30 });
    });
  }

  private async employeeScope(tx: Tx, actor: Actor, id: string) {
    if (id === actor.sub) return;
    const grant = await this.access.grant(tx, actor, 'users.view');
    if (!grant.scopes.includes('ALL') && (!grant.scopes.includes('DEPARTMENT') ||
      !await tx.userDepartment.findFirst({ where: { userId: id, departmentId: { in: grant.departmentIds } } })))
      throw new NotFoundException('Employee is unavailable.');
  }
}
