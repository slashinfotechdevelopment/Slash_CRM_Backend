import { Injectable } from '@nestjs/common';
import { ClientAccessService, active, departmentLabel, employeeFilter, userLabel } from '../../clients/services/client-access.service';
import { list, record, string } from '../../commercial-documents/utils/document-projection.util';
import { DealAccessService } from '../../deals/services/deal-access.service';
import { QuotationAccessService } from '../../quotations/services/quotation-access.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { choice, idText, pageNumbers, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { executionPermissions as p } from '../constants/execution-permissions.constants';
import { ProjectAccessService } from './project-access.service';

@Injectable()
export class ProjectLookupsService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: ProjectAccessService,
    private readonly clients: ClientAccessService, private readonly deals: DealAccessService, private readonly quotes: QuotationAccessService) {}

  find(actor: Actor, kind: unknown, term: unknown, department: unknown, selected?: unknown) {
    const type = choice(kind, ['departments', 'employees', 'clients', 'deals', 'acceptances'], 'lookup type');
    const exact = selected === undefined ? undefined : idText(selected);
    const search = term == null || term === '' ? undefined : requiredText(term, 'lookup search', 120);
    return this.txs.db.$transaction(async tx => {
      const grant = await this.access.grant(tx, actor, p.view);
      const departments = grant.scopes.includes('ALL') ? undefined : { in: grant.departmentIds };
      if (type === 'departments') return tx.department.findMany({ where: { id: exact ?? departments, ...active,
        AND: departments ? [{ id: departments }] : undefined,
        name: search ? { contains: search } : undefined }, select: departmentLabel, take: 50, orderBy: { name: 'asc' } });
      if (type === 'employees') {
        const id = idText(department);
        if (departments && !departments.in.includes(id)) return [];
        return tx.user.findMany({ where: { id: exact, ...employeeFilter(id), authenticationRetiredAt: null,
          name: search ? { contains: search } : undefined }, select: userLabel, take: 50, orderBy: { name: 'asc' } });
      }
      await this.access.grant(tx, actor, p.create);
      const clientScope = this.clients.where(await this.clients.grant(tx, actor, 'clients.view'));
      const clients = { AND: [clientScope, active] };
      if (type === 'clients') return tx.client.findMany({ where: { ...clients, id: exact,
        displayName: search ? { contains: search } : undefined }, select: { id: true, displayName: true, code: true },
        take: 50, orderBy: { displayName: 'asc' } });
      if (type === 'deals') {
        const scope = this.deals.where(await this.deals.grant(tx, actor, 'deals.view'));
        return tx.deal.findMany({ where: { AND: [scope, { id: exact, deletedAt: null, status: 'CONFIRMED', quotationAcceptance: null,
          serviceOffering: { type: 'DEVELOPMENT' },
          client: clients, title: search ? { contains: search } : undefined }] },
          select: { id: true, title: true, code: true }, take: 50, orderBy: { title: 'asc' } });
      }
      const quoteScope = this.quotes.where(await this.quotes.grant(tx, actor, 'quotations.view'));
      let dealScope;
      try { dealScope = this.deals.where(await this.deals.grant(tx, actor, 'deals.view')); }
      catch { dealScope = { OR: [] }; }
      const rows = await tx.quotationAcceptance.findMany({ where: { id: exact, quotation: { AND: [quoteScope,
        { number: search ? { contains: search } : undefined, client: clients }] },
        OR: [{ dealId: null }, { deal: { AND: [dealScope, { deletedAt: null, status: { not: 'CANCELLED' } }] } }] },
        select: { id: true, acceptedSnapshot: true, quotation: { select: { number: true } },
          revision: { select: { issuedSnapshot: true } }, projectAllocations: { select: { lineKey: true } } },
        orderBy: { confirmedAt: 'desc' }, take: 50 });
      return rows.map(row => {
        const used = new Set(row.projectAllocations.map(line => line.lineKey));
        const items = new Map(list(record(row.revision.issuedSnapshot).items).map(record).map(line =>
          [string(record(line.item).key), string(record(line.catalog).businessType)]));
        const config = record(record(row.acceptedSnapshot).configuration);
        const lines = list(config.items).map(record).filter(item => {
          const key = string(item.key), context = items.get(key);
          return item.selected === true && !used.has(key) && (!context || context === 'DEVELOPMENT');
        }).map(item => ({ key: string(item.key), description: string(item.description), total: string(record(item.amounts).grandTotal) }));
        return { id: row.id, name: row.quotation.number, currency: string(config.currency), lines };
      }).filter(row => row.lines.length);
    });
  }

  history(actor: Actor, id: string, query: unknown) {
    const { page, size, skip } = pageNumbers(query, 30);
    return this.txs.db.$transaction(async tx => {
      await this.access.row(tx, actor, id);
      const where = { module: 'execution', entityId: id, entityType: { in: ['Project', 'ProjectLifecycle', 'ProjectProgress',
        'ProjectMember', 'ProjectMilestone', 'ProjectDependency', 'ProjectDeliverable', 'ProjectDocument'] } };
      const [items, total] = await Promise.all([
        tx.auditLog.findMany({ where, select: { id: true, action: true, entityType: true, actorUserId: true, createdAt: true,
          newValues: true }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: size, skip }),
        tx.auditLog.count({ where }),
      ]);
      return { items, total, page, limit: size };
    });
  }
}
