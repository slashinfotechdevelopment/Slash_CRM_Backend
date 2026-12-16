import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { BillingAgreement, Prisma } from '../../../generated/prisma/client';
import { BillingSource } from '../../../generated/prisma/enums';
import { DealAccessService } from '../../deals/services/deal-access.service';
import { list, record, string } from '../../commercial-documents/utils/document-projection.util';
import { ProjectAccessService } from '../../projects/services/project-access.service';
import { QuotationAccessService } from '../../quotations/services/quotation-access.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { D, fixed } from '../../quotations/utils/quotation-calculation.util';
import { bad, choice, idText, object } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { TrainingAccessService } from '../../training/services/training-access.service';
import { BillingSourceTaxService } from './billing-source-tax.service';
import { BillingAccessService, billingAudit, billingLock, p } from './billing-access.service';
import { acceptedLine, available, digest, inr, json, money } from '../utils/billing-values.util';

type Origin = Pick<BillingAgreement, 'source' | 'originKey' | 'clientId'> &
  Partial<Pick<BillingAgreement, 'acceptanceId' | 'dealId' | 'projectId' | 'enrollmentId' | 'changeId'>>;
type SourceLine = ReturnType<typeof acceptedLine> & { key: string };
type Source = Origin & { evidence: unknown; lines: SourceLine[]; payment?: unknown; acceptedOn?: Date; frozenRate?: unknown };

@Injectable()
export class BillingSourcesService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: BillingAccessService,
    private readonly quotations: QuotationAccessService, private readonly deals: DealAccessService,
    private readonly projects: ProjectAccessService, private readonly training: TrainingAccessService, private readonly legacyTax: BillingSourceTaxService) {}

  register(actor: Actor, input: unknown) {
    const body = object(input, ['source', 'id', 'taxEvidence']);
    const source = choice(body.source, Object.values(BillingSource).filter(value => value !== 'DIRECT'), 'billing source');
    const id = idText(body.id);
    return this.txs.write(async tx => {
      const found = await this.resolve(tx, actor, source, id);
      const { evidence, lines, payment, acceptedOn, frozenRate, ...origin } = found;
      const client = await this.access.destination(tx, actor, origin.clientId, p.create);
      await billingLock(tx);
      const prior = await tx.billingAgreement.findUnique({ where: { originKey: origin.originKey } });
      if (prior) return this.access.agreement(tx, actor, prior.id);
            if (body.taxEvidence !== undefined && (!acceptedOn || lines.length !== 1))
        bad('supplementary tax evidence for a legacy commercial source');
      const enriched = body.taxEvidence === undefined ? lines : [{
        ...lines[0], ...await this.legacyTax.confirm(tx, body.taxEvidence, acceptedOn!, lines[0], frozenRate),
      }];
      return this.persist(tx, actor, { ...origin, clientId: client.id, evidence, lines: enriched, payment });
    });
  }

  async persist(tx: Tx, actor: Actor, source: Source) {
    const { evidence, lines, payment, acceptedOn: _acceptedOn, frozenRate: _frozenRate, ...origin } = source;
    const sourceValue = lines.reduce((sum, line) => sum.plus(line.total), D());
    if (!lines.length || sourceValue.lte(0)) bad('positive accepted agreement value');
    const obligations = record(payment);
    const advance = money(obligations.advance ?? '0');
    const final = money(obligations.final ?? fixed(sourceValue));
    if (!advance.plus(final).eq(sourceValue)) bad('commercial payment terms reconciliation');
    const linesHash = digest({ items: [...lines].sort((a, b) => a.key.localeCompare(b.key)) });
    const snapshot = json({ currency: 'INR', advance: fixed(advance), final: fixed(final), evidence, linesHash });
    const agreement = await tx.billingAgreement.create({ data: { ...origin, snapshot, sourceHash: digest(snapshot),
      creatorId: actor.sub, lines: { create: lines.map(line => ({ lineKey: line.key, total: money(line.total),
        snapshot: json(line) })) } }, include: { lines: true } });
    await billingAudit(tx, actor, 'BillingAgreement', agreement.id, 'REGISTER', { source: origin.source });
    return agreement;
  }

  private async resolve(tx: Tx, actor: Actor, source: Exclude<BillingSource, 'DIRECT'>, id: string): Promise<Source> {
    if (source === 'QUOTATION') return this.accepted(tx, actor, id);
    if (source === 'DEAL') return this.deal(tx, actor, id);
    if (source === 'CHANGE_ORDER') return this.change(tx, actor, id);
    if (source === 'PROJECT') {
      const project = await this.projects.row(tx, actor, id);
      if (project.acceptanceId) return this.accepted(tx, actor, project.acceptanceId);
      if (project.dealId) return this.deal(tx, actor, project.dealId);
      const allocation = await tx.projectAllocation.findUnique({ where: { projectId_lineKey: { projectId: id, lineKey: 'DIRECT' } } });
      if (!allocation) throw new ConflictException('This Project has no direct commercial allocation.');
      return this.directOrigin({ source, originKey: 'PROJECT:' + id, clientId: project.clientId, projectId: id },
        project.agreement, { ...allocation, description: project.name }, undefined, project.createdAt);
    }
    const enrollment = await tx.trainingEnrollment.findFirst({ where: { id,
      placements: { some: { activeSlot: 1, batch: await this.training.where(tx, actor) } } } });
    if (!enrollment) throw new NotFoundException('Enrollment is unavailable.');
    if (enrollment.financialType === 'FREE' || enrollment.financialType === 'STIPEND_BASED')
      throw new ConflictException('This internship has no customer fee obligation.');
    if (enrollment.acceptanceId) return this.accepted(tx, actor, enrollment.acceptanceId);
    if (enrollment.dealId) return this.deal(tx, actor, enrollment.dealId);
    return this.directOrigin({ source, originKey: 'ENROLLMENT:' + id, clientId: enrollment.clientId, enrollmentId: id },
            enrollment.agreement, { ...enrollment, description: 'Training enrollment' },
      trainingPayment(enrollment.agreement), enrollment.createdAt);
  }

  private directOrigin(origin: Origin, evidence: unknown, source: {
    currency: string; description: string; net: Prisma.Decimal; tax: Prisma.Decimal; total: Prisma.Decimal;
  }, payment?: unknown, acceptedOn?: Date, frozenRate?: unknown): Source {
    inr(source.currency);
    const line = acceptedLine({ description: source.description, unit: 'service' },
      { net: fixed(source.net), tax: fixed(source.tax), grandTotal: fixed(source.total) }, [], {});
    return { ...origin, evidence, payment, acceptedOn, frozenRate, lines: [{ key: 'DIRECT', ...line }] };
  }

  private async accepted(tx: Tx, actor: Actor, id: string): Promise<Source> {
    const draft = await tx.quotationAcceptance.findUnique({ where: { id }, select: { quotationId: true } });
    if (!draft) throw new NotFoundException('Accepted quotation is unavailable.');
    const quote = await this.quotations.row(tx, actor, draft.quotationId, undefined, true);
    if (quote.dealId) await this.deals.row(tx, actor, quote.dealId, undefined, false, true);
    const row = await tx.quotationAcceptance.findUniqueOrThrow({ where: { id }, include: { document: true,
      revision: { select: { issuedSnapshot: true } } } });
    if (row.dealId !== quote.dealId || digest(row.acceptedSnapshot) !== row.acceptedHash ||
      row.document.sha256 !== row.documentHash || row.document.state !== 'READY' || row.document.quotationRevisionId !== row.revisionId)
      throw new ConflictException('The accepted quotation failed its integrity check.');
    const configuration = record(record(row.acceptedSnapshot).configuration);
    inr(configuration.currency);
    const issued = new Map(list(record(row.revision.issuedSnapshot).items).map(entry => {
      const item = record(entry);
      return [string(record(item.item).key), item];
    }));
    const lines = list(configuration.items).map(record).filter(item => item.selected === true).map(item => {
      const key = string(item.key);
      const frozen = issued.get(key);
      if (!key || !frozen) bad('accepted quotation line provenance');
      return { key, ...acceptedLine({ ...record(frozen.item), ...item }, item.amounts, item.gst, frozen.tax) };
    });
    if (!lines.reduce((sum, line) => sum.plus(line.total), D()).eq(money(record(configuration.totals).grandTotal)))
      bad('accepted quotation line reconciliation');
    return { source: 'QUOTATION', originKey: 'QUOTATION:' + id, clientId: quote.clientId,
      acceptanceId: id, dealId: row.dealId, payment: configuration.payment, lines,
      evidence: { acceptedHash: row.acceptedHash, documentHash: row.documentHash, termsHash: row.termsHash,
        revisionId: row.revisionId, configuration } };
  }

  private async deal(tx: Tx, actor: Actor, id: string): Promise<Source> {
    const preliminary = await tx.quotationAcceptance.findUnique({ where: { dealId: id }, select: { id: true } });
    if (preliminary) return this.accepted(tx, actor, preliminary.id);
    const deal = await this.deals.row(tx, actor, id, undefined, false, true);
    if (await tx.quotationAcceptance.findUnique({ where: { dealId: id }, select: { id: true } }))
      throw new ConflictException('The primary quotation was accepted. Reload its agreement before billing.');
    if (!['CONFIRMED', 'COMPLETED'].includes(deal.status) || !deal.confirmationSnapshot)
      throw new ConflictException('Billing requires a confirmed Deal.');
    const snapshot = record(deal.confirmationSnapshot), total = money(snapshot.customerPayable), tax = money(snapshot.taxAmount);
    return this.directOrigin({ source: 'DEAL', originKey: 'DEAL:' + id, clientId: deal.clientId, dealId: id },
      snapshot, { currency: string(snapshot.currency), description: string(record(record(snapshot.catalog).offering).title) || deal.title,
        net: total.minus(tax), tax, total }, undefined, deal.confirmedAt ?? deal.createdAt, snapshot.taxRate);
  }

  private async change(tx: Tx, actor: Actor, id: string): Promise<Source> {
    const row = await tx.changeOrderAcceptance.findUnique({ where: { id }, include: { order: true } });
    if (!row) throw new NotFoundException('Accepted Change Order is unavailable.');
    const project = await this.projects.row(tx, actor, row.order.projectId);
    const visible = await this.projects.rows(tx, actor, 'change_orders.view');
    if (!await tx.project.count({ where: { id: project.id, AND: [visible] } }))
      throw new NotFoundException('Accepted Change Order is unavailable.');
    if (row.snapshotHash !== digest(row.snapshot)) throw new ConflictException('Change Order snapshot integrity check failed.');
    const snapshot = record(row.snapshot), document = record(snapshot.document), totals = record(snapshot.totals);
    inr(document.currency);
    const amounts = new Map(list(totals.items).map(value => [string(record(value).key), record(value)]));
    const lines = list(document.items).map(record).flatMap(entry => {
      const item = record(entry.item), key = string(item.key), values = amounts.get(key);
      return values ? [{ key, ...acceptedLine(item, values, values.components, entry.tax) }] : [];
    });
    if (!lines.reduce((sum, line) => sum.plus(line.total), D()).eq(money(totals.grandTotal))) bad('Change Order reconciliation');
    return { source: 'CHANGE_ORDER', originKey: 'CHANGE_ORDER:' + id, clientId: project.clientId, changeId: id,
      evidence: { revisionId: row.revisionId, documentHash: row.documentHash, snapshotHash: row.snapshotHash, document },
      payment: snapshot.payment, lines };
  }

  detail(actor: Actor, id: string) {
    return this.txs.db.$transaction(async tx => {
      const agreement = await this.access.agreement(tx, actor, idText(id));
      const [projects, training] = await Promise.all([
        tx.projectAllocation.aggregate({ where: agreement.acceptanceId ? { acceptanceId: agreement.acceptanceId } :
          agreement.dealId ? { dealRevenueId: agreement.dealId } : { projectId: agreement.projectId ?? '' }, _sum: { total: true } }),
        tx.trainingEnrollment.aggregate({ where: agreement.acceptanceId ? { acceptanceId: agreement.acceptanceId } :
          agreement.dealId ? { dealRevenueId: agreement.dealId } : { id: agreement.enrollmentId ?? '' }, _sum: { total: true } }),
      ]);
      const total = agreement.lines.reduce((sum, line) => sum.plus(line.total), D());
      const allocated = D(projects._sum.total ?? 0).plus(training._sum.total ?? 0);
      const remaining = agreement.lines.reduce((sum, line) => sum.plus(available(line)), D());
      return { ...agreement, total: fixed(total), allocated: fixed(allocated), unallocated: fixed(total.minus(allocated)),
        remaining: fixed(remaining) };
    });
  }
}

function trainingPayment(evidence: unknown) {
  const payment = record(record(evidence).payment);
  return { advance: record(payment.advance).amount, final: record(payment.final).amount };
}