import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { BillingAgreementLine, Prisma } from '../../../generated/prisma/client';
import { BillingKind, BillingMethod } from '../../../generated/prisma/enums';
import { list, record, string } from '../../commercial-documents/utils/document-projection.util';
import { D, fixed } from '../../quotations/utils/quotation-calculation.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { bad, choice, dateOnly, idText, object } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { BillingAccessService, billingAudit, billingLock, p } from './billing-access.service';
import { assertLineTax, BillingPartiesService } from './billing-parties.service';
import { scheduleCapacity } from '../repositories/billing-schedule-capacity.repository';
import { commercialTerms } from './billing-source-tax.service';
import { BillingMilestonesService } from './billing-milestones.service';
import { BillingPolicyService } from './billing-policy.service';
import { adjustment, apportion, available, billingKey, digest, inr, json, money, sliceLine, statutory } from '../utils/billing-values.util';

const amounts = ['net', 'tax', 'itemDiscount', 'overallDiscount'] as const;
export const activeBilling = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'ISSUED'] as const;

export function readDraft(input: unknown) {
  const body = object(input, ['key', 'kind', 'method', 'currency', 'clientId', 'addressId', 'place', 'dueOn', 'allocations', 'milestoneId']);
  const kind = choice(body.kind, Object.values(BillingKind), 'billing document type');
  const method = choice(body.method, Object.values(BillingMethod), 'billing method');
  inr(body.currency);
  if (adjustment(kind) || method === 'HOURLY') bad('document-specific billing workflow');
  if (!Array.isArray(body.allocations) || !body.allocations.length || body.allocations.length > 100) bad('billing allocations');
  const allocations = body.allocations.map(entry => {
    const row = object(entry, ['lineId', 'total']);
    const total = money(row.total);
    if (total.lte(0)) bad('positive billing allocation');
    return { lineId: idText(row.lineId), total: fixed(total) };
  }).sort((a, b) => a.lineId.localeCompare(b.lineId));
  if (new Set(allocations.map(row => row.lineId)).size !== allocations.length) bad('duplicate invoice line allocation');
  return { key: billingKey(body.key), clientId: idText(body.clientId), addressId: body.addressId ? idText(body.addressId) : null,
    place: body.place, milestoneId: method === 'MILESTONE' ? idText(body.milestoneId) : null, dueOn: body.dueOn ? dateOnly(body.dueOn, 'due date') : null, kind, method, allocations };
}

type Draft = Omit<ReturnType<typeof readDraft>, 'method'> & { method: BillingMethod };

@Injectable()
export class BillingDraftsService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: BillingAccessService,
    private readonly parties: BillingPartiesService, private readonly policy: BillingPolicyService, private readonly milestones: BillingMilestonesService) {}

  create(actor: Actor, input: unknown) {
    const draft = readDraft(input);
    return this.txs.write(async tx => {
      await billingLock(tx);
      return this.save(tx, actor, draft);
    });
  }

  async save(tx: Tx, actor: Actor, draft: Draft, options?: { requestHash?: string; original?: { id: string; number: string; issuedAt: Date; reason: string; terms: string }; occurrenceId?: string }) {
    const { key, kind, clientId, method } = draft;
    await this.access.destination(tx, actor, clientId, options?.original ? p.adjust : p.create);
    const operationKey = digest({ actor: actor.sub, clientId, key }), requestHash = options?.requestHash ?? digest(draft);
    const existing = await tx.billingInvoice.findUnique({ where: { operationKey } });
    if (existing) {
      if (existing.requestHash !== requestHash) throw new ConflictException('The billing key was used with different details.');
      return this.access.invoice(tx, actor, existing.id);
    }
    if ((method === 'ADVANCE') !== (kind === 'ADVANCE_REQUEST')) bad('advance request document and method');
    const parties = await this.parties.resolve(tx, clientId, draft.addressId, draft.place, kind);
    const policy = await this.policy.current(tx);
    const claims = [];
    const agreed = new Map<string, Prisma.Decimal>();
    const advanceLimits = new Map<string, Prisma.Decimal>();
    const capacity = new Map<string, Map<string, Prisma.Decimal>>();
    const selected = new Set(draft.allocations.map(row => row.lineId));
    for (const allocation of draft.allocations) {
      const line = await tx.billingAgreementLine.findUnique({ where: { id: allocation.lineId } });
      if (!line) throw new NotFoundException('Agreement line is unavailable.');
      const agreement = await this.access.agreement(tx, actor, line.agreementId);
      if (agreement.clientId !== clientId) bad('consolidated Client');
      if (method !== 'HOURLY' && statutory(kind) && record(line.snapshot).pricing === 'HOURLY') bad('approved Work Log allocation for hourly terms');
      if (method === 'CHANGE_ORDER' && agreement.source !== 'CHANGE_ORDER') bad('accepted Change Order allocation');
      const amount = money(allocation.total);
      agreed.set(agreement.id, D(agreed.get(agreement.id) ?? 0).plus(amount));
      advanceLimits.set(agreement.id, money(record(agreement.snapshot).advance));
      if (!capacity.has(agreement.id))
        capacity.set(agreement.id, await scheduleCapacity(tx, agreement.id, kind, options?.occurrenceId));
      const planned = capacity.get(agreement.id)!;
      if (statutory(kind) && amount.gt(available(line).minus(planned.get(line.id) ?? 0)))
        throw new ConflictException('This line exceeds billable value after scheduled obligations.');
      if (method === 'FINAL') {
        if (agreement.lines.some(row => available(row).gt(0) && !selected.has(row.id)) ||
          !amount.eq(available(line)) || [...planned.values()].some(value => value.gt(0)))
          throw new ConflictException('Final billing requires every remaining line and no future obligations.');
        const existingFinal = await tx.billingClaim.count({ where: { line: { agreementId: agreement.id },
          invoice: { method: 'FINAL', status: { in: [...activeBilling] } } } });
        if (existingFinal) throw new ConflictException('Final billing has already been reserved or issued for the agreement.');
      }
      const snapshot = statutory(kind) ? await residualClaim(tx, line, amount) : sliceLine(line.snapshot, D(), amount);
      assertLineTax(snapshot, parties, kind === 'DEBIT_NOTE' ? 'INVOICE' : kind);
      claims.push({ lineId: line.id, total: amount, snapshot: json({ ...snapshot, agreementTerms: commercialTerms(agreement.snapshot) }) });
    }
    if (kind === 'ADVANCE_REQUEST') {
      for (const [agreement, amount] of agreed) {
        const prior = await tx.billingClaim.aggregate({ where: { line: { agreementId: agreement },
          invoice: { kind, status: { in: [...activeBilling] } } }, _sum: { total: true } });
        const plannedAmount = [...capacity.get(agreement)!.values()].reduce((sum, value) => sum.plus(value), D());
        if (D(prior._sum.total ?? 0).plus(amount).plus(plannedAmount).gt(advanceLimits.get(agreement)!))
          throw new ConflictException('This exceeds the agreement-level advance obligation.');
      }
    }
    const milestone = draft.milestoneId ? await this.milestones.verify(tx, actor, draft.milestoneId,
      [...selected], kind, true, options?.occurrenceId) : null;
    const prepared = json({ ...financialSnapshot(draft, claims, parties, policy), milestone });
    const original = options?.original;
    if (original) {
      const prior = await tx.billingInvoice.findUniqueOrThrow({ where: { id: original.id }, select: { financial: true } });
      const legal = (source: unknown) => {
        const snapshot = record(source);
        const organization = record(snapshot.organization), client = record(snapshot.client);
        return { seller: organization.legalName, registration: organization.gstin, client: client.legalName,
          clientGstin: client.gstin, address: snapshot.address, place: snapshot.place };
      };
      if (digest(legal(prior.financial)) !== digest(legal(prepared)))
        throw new ConflictException('An adjustment must use the original legal and billing details.');
    }
    const financial = original ? json({ ...prepared, originalNumber: original.number, originalIssuedAt: original.issuedAt,
      publicTerms: original.reason, supportingTermsReference: original.terms }) : prepared;
    const row = await tx.billingInvoice.create({ data: { operationKey, requestHash, clientId, creatorId: actor.sub, kind,
      method, originalId: original?.id, dueOn: draft.dueOn, financial, financialHash: digest(financial), claims: { create: claims } }, include: { claims: true } });
    if (statutory(kind)) {
      for (const claim of claims) await tx.billingAgreementLine.update({ where: { id: claim.lineId },
        data: { reserved: { increment: claim.total } } });
    }
    await billingAudit(tx, actor, 'BillingInvoice', row.id, 'DRAFT_CREATED', { financialHash: row.financialHash });
    return row;
  }
}

async function residualClaim(tx: Tx, line: BillingAgreementLine, amount: Prisma.Decimal) {
  const previous = await tx.billingClaim.findMany({ where: { lineId: line.id, invoice: { OR: [
    { kind: { in: ['INVOICE', 'BILL_OF_SUPPLY', 'DEBIT_NOTE'] }, status: { in: [...activeBilling] } },
    { kind: 'CREDIT_NOTE', status: 'ISSUED' },
  ] } }, select: { snapshot: true, invoice: { select: { kind: true } } } });
  const direction = (entry: typeof previous[number]) =>
    entry.invoice.kind === 'CREDIT_NOTE' ? (record(entry.snapshot).mode === 'CORRECTION_REBILL' ? -1 : 0) : 1;
  const source = record(line.snapshot);
  const left = available(line);
  const residual = (key: string) => previous.reduce((sum, entry) => sum.minus(D(string(record(entry.snapshot)[key]) || '0').mul(direction(entry))),
    D(string(source[key]) || '0'));
  const components = list(source.gst).map(record);
  const remainingGst = components.map(part => previous.reduce((sum, entry) => {
    const component = list(record(entry.snapshot).gst).map(record).find(row => row.kind === part.kind);
    return sum.minus(D(string(component?.amount) || '0').mul(direction(entry)));
  }, money(part.amount)));
  const values = [residual('net'), ...remainingGst];
  if (values.some(value => value.lt(0)) || !values.reduce((sum, value) => sum.plus(value), D()).eq(left))
    throw new ConflictException('The billing line needs financial reconciliation.');
  const [net, ...gst] = apportion(amount, values);
  return { ...sliceLine(line.snapshot, D(), amount), net: fixed(net), tax: fixed(amount.minus(net)),
    quantity: residual('quantity').mul(amount).div(left).toDecimalPlaces(6).toFixed(6),
    itemDiscount: fixed(residual('itemDiscount').mul(amount).div(left)),
    overallDiscount: fixed(residual('overallDiscount').mul(amount).div(left)),
    gst: components.map((part, index) => ({ ...part, amount: fixed(gst[index]) })) };
}

function financialSnapshot(draft: Draft, claims: { total: Prisma.Decimal; snapshot: Prisma.InputJsonObject }[],
  parties: Awaited<ReturnType<BillingPartiesService['resolve']>>, policy: Awaited<ReturnType<BillingPolicyService['current']>>) {
  const total = claims.reduce((sum, row) => sum.plus(row.total), D());
  const sum = (key: typeof amounts[number]) => claims.reduce((n, row) => n.plus(string(row.snapshot[key]) || '0'), D());
  const price = policy.rounding === 'RUPEE' && statutory(draft.kind) ? total.toDecimalPlaces(0) : total;
  if (price.lte(0)) bad('positive invoice total after rounding');
  const discount = sum('itemDiscount').plus(sum('overallDiscount'));
  const gross = sum('net').plus(discount);
  return json({ schemaVersion: 1, kind: draft.kind, method: draft.method, currency: 'INR', ...parties,
    policyVersion: policy.version, dueOn: draft.dueOn?.toISOString().slice(0, 10) ?? null,
    net: fixed(sum('net')), tax: fixed(sum('tax')), itemDiscount: fixed(sum('itemDiscount')), overallDiscount: fixed(sum('overallDiscount')),
    discountPercent: gross.gt(0) ? discount.mul(100).div(gross).toFixed(4) : '0.0000',
    totalBeforeRounding: fixed(total), total: fixed(price), rounding: fixed(price.minus(total)),
    publicTerms: [...new Set(claims.map(claim => string(claim.snapshot.agreementTerms)).filter(Boolean))].join('\n\n'),
    lines: claims.map(claim => claim.snapshot) });
}
