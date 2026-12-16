import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, Project } from '../../../generated/prisma/client';
import { ClientAccessService } from '../../clients/services/client-access.service';
import { DealAccessService } from '../../deals/services/deal-access.service';
import { list, record, string } from '../../commercial-documents/utils/document-projection.util';
import { hash } from '../../commercial-documents/services/issued-documents.service';
import { records } from '../../commercial-engagement/utils/acceptance-values.util';
import { QuotationAccessService } from '../../quotations/services/quotation-access.service';
import { D, amountLimit } from '../../quotations/utils/quotation-calculation.util';
import { bad, choice, decimal, idText, object, optionalBool, requiredText } from '../../settings/utils/settings-input.util';
import { changeNet } from '../utils/project-commercial-values.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';

type Allocation = Omit<Prisma.ProjectAllocationUncheckedCreateInput, 'projectId'>;
type Source = Pick<Project, 'source' | 'clientId' | 'dealId' | 'acceptanceId' | 'currency'> &
  { agreement: Prisma.InputJsonObject; allocations: Allocation[] };
const price = (value: unknown) => decimal(value, 'commercial amount', 2, amountLimit);
const currencyCode = (value: unknown) => requiredText(value, 'currency', 3, /^[A-Z]{3}$/);
const json = (value: unknown): Prisma.InputJsonObject => JSON.parse(JSON.stringify(value));
const lineKey = (value: unknown) => requiredText(value, 'accepted line key', 40, /^[a-zA-Z0-9_-]+$/);

@Injectable()
export class ProjectCommercialService {
  constructor(private readonly clients: ClientAccessService, private readonly deals: DealAccessService,
    private readonly quotations: QuotationAccessService) {}

  async resolve(tx: Tx, actor: Actor, value: unknown): Promise<Source> {
    const body = object(value, ['type', 'clientId', 'dealId', 'acceptanceId', 'lineKeys', 'claimRevenue', 'terms']);
    const source = choice(body.type, ['DIRECT', 'DEAL', 'ACCEPTED_QUOTATION'], 'project source');
    if (source === 'ACCEPTED_QUOTATION') return this.accepted(tx, actor, idText(body.acceptanceId), body.lineKeys);
    if (source === 'DEAL') return this.deal(tx, actor, idText(body.dealId), optionalBool(body.claimRevenue));
    const client = await this.clients.parent(tx, actor, idText(body.clientId), undefined, 'current', true);
    if (client.status !== 'ACTIVE') throw new BadRequestException('Choose an active client.');
    const terms = object(body.terms, ['currency', 'net', 'tax', 'scope', 'terms']);
    const currency = currencyCode(terms.currency), net = price(terms.net), tax = price(terms.tax), total = net.plus(tax);
    if (total.gt(amountLimit)) bad('direct project total');
    const agreement = { provenance: 'DIRECT_TERMS', currency, net: net.toFixed(2), tax: tax.toFixed(2),
      total: total.toFixed(2), scope: requiredText(terms.scope, 'direct scope', 12000),
      terms: requiredText(terms.terms, 'direct terms', 12000) };
    return { source, clientId: client.id, dealId: null, acceptanceId: null, currency, agreement,
      allocations: [{ lineKey: 'DIRECT', currency, net, tax, total, snapshot: agreement }] };
  }

  async read(tx: Tx, project: Project) {
    const allocations = await tx.projectAllocation.findMany({ where: { projectId: project.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    const accepted = project.acceptanceId && await tx.quotationAcceptance.findUnique({ where: { id: project.acceptanceId } });
    let agreementAllocation = null;
    if (accepted) {
      const agreementTotal = D(price(record(record(record(accepted.acceptedSnapshot).configuration).totals).grandTotal));
      const [projects, training] = await Promise.all([
        tx.projectAllocation.aggregate({ where: { acceptanceId: accepted.id }, _sum: { total: true } }),
        tx.trainingEnrollment.aggregate({ where: { acceptanceId: accepted.id }, _sum: { total: true } }),
      ]);
      const allocated = D(projects._sum.total ?? 0).plus(training._sum.total ?? 0);
      agreementAllocation = { total: agreementTotal.toFixed(2), allocated: allocated.toFixed(2),
        unallocated: agreementTotal.minus(allocated).toFixed(2) };
    }
    if (project.source === 'DEAL' && project.dealId) {
      const total = price(record(record(project.agreement).snapshot).customerPayable);
      const claimed = await tx.projectAllocation.findUnique({ where: { dealRevenueId: project.dealId }, select: { total: true } });
      const allocated = D(claimed?.total ?? 0);
      agreementAllocation = { total: total.toFixed(2), allocated: allocated.toFixed(2), unallocated: total.minus(allocated).toFixed(2) };
    }
    const changes = await tx.changeOrderAcceptance.findMany({
      where: { order: { projectId: project.id } }, select: { orderId: true, snapshot: true, confirmedAt: true },
    });
    return { source: project.source, currency: project.currency, agreement: project.agreement, allocations,
      agreementAllocation, acceptedChanges: changes,
      netProjectRevenue: allocations.reduce((sum, row) => sum.plus(row.net), D())
        .plus(changes.reduce((sum, row) => sum.plus(changeNet(row.snapshot)), D())).toFixed(2) };
  }

  private async accepted(tx: Tx, actor: Actor, id: string, keys: unknown): Promise<Source> {
    const accept = await tx.quotationAcceptance.findUnique({ where: { id }, include: {
      document: { select: { state: true, sha256: true, quotationRevisionId: true } },
      revision: { select: { issuedSnapshot: true, status: true, quotationId: true } },
    } });
    if (!accept) throw new NotFoundException('Accepted quotation not found.');
    const quote = await this.quotations.row(tx, actor, accept.quotationId, undefined, true);
    const deal = accept.dealId ? await this.deals.row(tx, actor, accept.dealId, undefined, false, true) : null;
    await tx.$queryRaw`SELECT id FROM quotation_acceptances WHERE id = ${id} FOR UPDATE`;
    const client = await this.clients.parent(tx, actor, quote.clientId, undefined, 'current', true);
    const integrity = accept.acceptedHash === hash(records(accept.acceptedSnapshot)) &&
      accept.document.state === 'READY' && accept.document.sha256 === accept.documentHash &&
      accept.document.quotationRevisionId === accept.revisionId && accept.revision.quotationId === quote.id;
    if (!integrity || client.status !== 'ACTIVE' || quote.dealId !== accept.dealId ||
        (deal && (deal.clientId !== client.id || deal.status === 'CANCELLED'))) {
      throw new ConflictException('The accepted source is unavailable or requires reconciliation.');
    }
    if (deal && (await tx.projectAllocation.findUnique({ where: { dealRevenueId: deal.id } }) ||
      await tx.trainingEnrollment.findUnique({ where: { dealRevenueId: deal.id } })))
      throw new ConflictException('The confirmed Deal revenue is already allocated.');
    if (!Array.isArray(keys) || keys.length === 0 || keys.length > 200) bad('accepted line selection');
    const selected = keys.map(lineKey);
    if (new Set(selected).size !== selected.length) bad('duplicate accepted line');
    const config = record(record(accept.acceptedSnapshot).configuration), currency = currencyCode(config.currency);
    const items = new Map(list(config.items).map(item => [string(record(item).key), record(item)]));
    const issuedItems = new Map(list(record(accept.revision.issuedSnapshot).items).map(row =>
      [string(record(record(row).item).key), record(row)]));
    const agreement = json({ provenance: 'ACCEPTED_QUOTATION', acceptanceId: id, quotationId: quote.id,
      revisionId: accept.revisionId, acceptedHash: accept.acceptedHash, documentHash: accept.documentHash,
      termsHash: accept.termsHash, number: config.number, currency, totals: config.totals,
      terms: config.terms, agreementPayment: config.payment, confirmedAt: accept.confirmedAt });
    const allocations = selected.map(key => {
      const item = items.get(key), issued = issuedItems.get(key);
      if (!item || item.selected !== true || !issued) bad('selected accepted line');
      const businessType = record(issued.catalog).businessType;
      if (businessType && businessType !== 'DEVELOPMENT') bad('accepted Development line');
      const amounts = record(item.amounts);
      return { lineKey: key, acceptanceId: id, currency, net: price(amounts.net), tax: price(amounts.tax),
        total: price(amounts.grandTotal), snapshot: json({ ...item, tax: issued.tax, catalog: issued.catalog,
          acceptanceId: id, quotationId: quote.id, revisionId: accept.revisionId }) };
    });
    if (await tx.projectAllocation.count({ where: { acceptanceId: id, lineKey: { in: selected } } }) ||
      await tx.trainingEnrollment.count({ where: { acceptanceId: id, acceptanceLine: { in: selected } } }))
      throw new ConflictException('One or more accepted lines already belong to a project.');
    return { source: 'ACCEPTED_QUOTATION', clientId: client.id, dealId: deal?.id ?? null,
      acceptanceId: id, currency, agreement, allocations };
  }

  private async deal(tx: Tx, actor: Actor, id: string, claim: boolean): Promise<Source> {
    const deal = await this.deals.row(tx, actor, id, undefined, false, true);
    if (deal.status !== 'CONFIRMED' || !deal.confirmationSnapshot)
      throw new BadRequestException('Choose a confirmed Development Deal.');
    if (await tx.quotationAcceptance.findUnique({ where: { dealId: id } }))
      throw new ConflictException('Use the accepted primary quotation as the project source.');
    const client = await this.clients.parent(tx, actor, deal.clientId, undefined, 'current', true);
    if (client.status !== 'ACTIVE') throw new BadRequestException('Choose an active client.');
    const snapshot = record(deal.confirmationSnapshot);
    const currency = currencyCode(snapshot.currency), total = price(snapshot.customerPayable), tax = price(snapshot.taxAmount);
    if (total.lt(tax) || record(snapshot.catalog).businessType !== 'DEVELOPMENT')
      throw new ConflictException('The Deal source requires reconciliation.');
    if (claim && (await tx.projectAllocation.findUnique({ where: { dealRevenueId: id } }) ||
        await tx.trainingEnrollment.findUnique({ where: { dealRevenueId: id } })))
      throw new ConflictException('The confirmed Deal revenue already belongs to a project.');
    const agreement = json({ provenance: 'CONFIRMED_DEAL', dealId: id, snapshot, currency, claimsRevenue: claim });
    return { source: 'DEAL', clientId: client.id, dealId: id, acceptanceId: null, currency, agreement,
      allocations: claim ? [{ lineKey: 'DEAL', dealRevenueId: id, currency, net: total.minus(tax), tax, total,
        snapshot: json({ ...snapshot, dealId: id }) }] : [] };
  }
}
