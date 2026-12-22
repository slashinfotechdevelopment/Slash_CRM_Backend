import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { active, ClientAccessService, type Tx } from '../../clients/services/client-access.service';
import { excludedCommercialDealStatuses } from '../../deals/constants/deal-lifecycle.constants';
import { DealAccessService } from '../../deals/services/deal-access.service';
import { QuotationAccessService, type Actor, type Ownership } from '../../quotations/services/quotation-access.service';
import { id, optionalId } from '../../quotations/utils/quotation-input.util';
import { bad } from '../../settings/utils/settings-input.util';
import { commercialPermissions as p } from '../../commercial-documents/constants/document-permissions.constants';

@Injectable()
export class ProposalAccessService {
  constructor(private readonly scope: QuotationAccessService, private readonly clients: ClientAccessService,
    private readonly deals: DealAccessService) {}

  async where(tx: Tx, actor: Actor, permission: string = p.proposalView): Promise<Prisma.ProposalWhereInput> {
    const grants = await Promise.all([...new Set<string>([p.proposalView, permission])].map(code => this.scope.grant(tx, actor, code)));
    return { AND: grants.map(grant => {
      if (grant.scopes.includes('ALL')) return {};
      const OR: Prisma.ProposalWhereInput[] = [];
      if (grant.scopes.includes('OWN')) OR.push({ createdById: grant.actorId });
      if (grant.scopes.includes('ASSIGNED')) OR.push({ assignedToId: grant.actorId });
      if (grant.scopes.includes('DEPARTMENT')) OR.push({ departmentId: { in: grant.departmentIds } });
      return { OR };
    }) };
  }

  async row(tx: Tx, actor: Actor, key: string, permission: string = p.proposalView, lock = false) {
    const where = await this.where(tx, actor, permission);
    if (lock) await tx.$queryRaw`SELECT id FROM proposals WHERE id = ${key} FOR UPDATE`;
    const existing = await tx.proposal.findFirst({ where: { ...where, id: key } });
    if (!existing) throw new NotFoundException('Proposal not found.');
    return existing;
  }

  async source(tx: Tx, actor: Actor, body: Record<string, unknown>) {
    const revisionId = optionalId(body.quotationRevisionId);
    const revision = revisionId ? await tx.quotationRevision.findUnique({ where: { id: revisionId }, include: { quotation: true } }) : null;
    if (revisionId && !revision?.issuedAt) bad('exact issued quotation reference');
    if (revision) {
      await this.scope.row(tx, actor, revision.quotationId);
      if (!revision.current) await this.scope.require(tx, actor, 'quotations.view_history', revision.quotation);
    }
    const dealId = optionalId(body.dealId ?? revision?.quotation.dealId);
    const deal = dealId ? await this.deals.row(tx, actor, dealId, undefined, false, true) : null;
    if (deal && excludedCommercialDealStatuses.proposal.includes(deal.status)) bad('active Deal');
    const clientId = id(body.clientId ?? revision?.quotation.clientId ?? deal?.clientId);
    const client = await this.clients.parent(tx, actor, clientId, undefined, 'current', true);
    if (client.status !== 'ACTIVE' || (deal && deal.clientId !== clientId) ||
        (revision && (revision.quotation.clientId !== clientId || revision.quotation.dealId !== dealId)))
      bad('Client, Deal or quotation relationship');
    return { client, deal, revision, refs: { clientId, dealId, quotationRevisionId: revisionId,
      departmentId: id(body.departmentId ?? deal?.departmentId ?? client.departmentId),
      assignedToId: optionalId(body.assignedToId === undefined ? deal?.assignedToId : body.assignedToId), createdById: actor.sub } };
  }

  async destination(tx: Tx, actor: Actor, owner: Ownership) {
    const grant = await this.scope.grant(tx, actor, p.proposalCreate);
    if (!this.scope.matches(grant, owner) || (!grant.scopes.includes('ALL') && !grant.departmentIds.includes(owner.departmentId)))
      throw new ForbiddenException('The proposal department is outside your scope.');
    if (!await tx.department.findFirst({ where: { id: owner.departmentId, ...active } })) bad('active department');
    if (owner.assignedToId) await this.employee(tx, owner.departmentId, owner.assignedToId);
  }

  employee(tx: Tx, departmentId: string, userId: string) { return this.scope.employee(tx, departmentId, userId); }
}
