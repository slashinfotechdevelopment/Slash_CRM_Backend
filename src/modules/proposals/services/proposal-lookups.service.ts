import { ForbiddenException, Injectable } from '@nestjs/common';
import { commercialPermissions as p } from '../../commercial-documents/constants/document-permissions.constants';
import { active, ClientAccessService, employeeFilter } from '../../clients/services/client-access.service';
import { QuotationAccessService } from '../../quotations/services/quotation-access.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { choice, idText, object, pageNumbers, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { ProposalAccessService } from './proposal-access.service';

@Injectable()
export class ProposalLookupsService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: QuotationAccessService,
    private readonly proposals: ProposalAccessService, private readonly clients: ClientAccessService) {}

  get(actor: Actor, raw: unknown) {
    const body = object(raw, ['kind', 'proposalId', 'clientId', 'departmentId', 'search', 'page', 'limit', 'filter']);
    const kind = choice(body.kind, ['departments', 'employees', 'contacts'], 'proposal lookup');
    const search = body.search ? requiredText(body.search, 'lookup search', 120) : undefined;
    const { size, skip } = pageNumbers(body.page, body.limit);
    return this.txs.db.$transaction(async tx => {
      const owner = body.proposalId ? await this.proposals.row(tx, actor, idText(body.proposalId), p.proposalEdit) : null;
      const grant = await this.access.grant(tx, actor, owner ? p.proposalEdit : body.filter === 'true' ? p.proposalView : p.proposalCreate);
      const departments = { ...active, ...(!grant.scopes.includes('ALL') ? { id: { in: grant.departmentIds } } : {}) };
      if (kind === 'departments') return tx.department.findMany({ where: { ...departments, name: { contains: search } },
        select: { id: true, name: true, code: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip, take: size });
      if (kind === 'employees') {
        const departmentId = idText(owner?.departmentId ?? body.departmentId);
        if (owner?.departmentId !== departmentId &&
          !await tx.department.findFirst({ where: { AND: [departments, { id: departmentId }] }, select: { id: true } }))
          throw new ForbiddenException('This department is outside your scope.');
        return tx.user.findMany({ where: { ...employeeFilter(departmentId), name: { contains: search } },
          select: { id: true, name: true, userCode: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip, take: size });
      }
      const clientId = idText(owner?.clientId ?? body.clientId);
      await this.clients.parent(tx, actor, clientId);
      return tx.clientContact.findMany({ where: { clientId, ...active, name: { contains: search } },
        select: { id: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip, take: size });
    });
  }
}
