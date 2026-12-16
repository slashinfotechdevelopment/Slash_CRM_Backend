import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { list, record, string } from '../../commercial-documents/utils/document-projection.util';
import { D, fixed } from '../../quotations/utils/quotation-calculation.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { previewDay } from '../../settings/documents/services/document-numbering.service';
import { bad, choice, dateOnly, idText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { BillingAccessService, billingAudit, billingLock, p } from './billing-access.service';
import { reconcileCreditRounding } from '../utils/billing-rounding.util';
import { activeBilling } from './billing-drafts.service';
import { BillingPolicyService } from './billing-policy.service';
import { apportion, billingKey, digest, json, money } from '../utils/billing-values.util';

const modes = ['COMMERCIAL_REDUCTION', 'CORRECTION_REBILL'] as const;
const creditReasons = ['EXCESS_VALUE_OR_TAX', 'RETURNED_GOODS', 'DEFICIENT_SUPPLY'] as const;

@Injectable()
export class BillingAdjustmentsService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: BillingAccessService,
    private readonly policy: BillingPolicyService) {}

  createCredit(actor: Actor, rawId: string, input: unknown) {
    const body = object(input, ['key', 'mode', 'taxEffect', 'reasonCode', 'reason', 'supplyOn', 'annualReturnFiledOn', 'gstEvidence', 'lines']);
    const id = idText(rawId), key = billingKey(body.key);
    const mode = choice(body.mode, modes, 'credit allocation mode');
    const taxEffect = choice(body.taxEffect ?? 'STATUTORY', ['STATUTORY', 'COMMERCIAL_ONLY'], 'credit tax treatment');
    const commercial = taxEffect === 'COMMERCIAL_ONLY';
    if (commercial && mode !== 'COMMERCIAL_REDUCTION') bad('commercial credit as a permanent reduction');
    const reasonCode = commercial ? 'COMMERCIAL_CONCESSION' : choice(body.reasonCode, creditReasons, 'statutory credit reason');
    const reason = requiredText(body.reason, 'credit explanation', 500);
    const gstEvidence = commercial ? null : requiredText(body.gstEvidence, 'verified GST credit eligibility and incidence evidence', 1000);
    const supplyOn = commercial ? null : day(body.supplyOn);
    const annualReturnFiledOn = body.annualReturnFiledOn ? day(body.annualReturnFiledOn) : null;
    if (supplyOn) assertCreditWindow(supplyOn, annualReturnFiledOn, previewDay(undefined));
    if (!Array.isArray(body.lines) || !body.lines.length || body.lines.length > 100) bad('credited invoice lines');
    const inputs = body.lines.map(entry => {
      const line = object(entry, ['claimId', 'total']);
      const total = money(line.total);
      if (total.lte(0)) bad('positive credit value');
      return { claimId: idText(line.claimId), total: fixed(total) };
    }).sort((a, b) => a.claimId.localeCompare(b.claimId));
    if (new Set(inputs.map(entry => entry.claimId)).size !== inputs.length) bad('duplicate credit line');
    const operationKey = digest({ actor: actor.sub, key, originalId: id });
    const requestHash = digest({ mode, taxEffect, reason, reasonCode, supplyOn, annualReturnFiledOn, gstEvidence, inputs });
    return this.txs.write(async tx => {
      await billingLock(tx);
      const original = await this.access.invoice(tx, actor, id, p.adjust);
      await this.access.destination(tx, actor, original.clientId, p.adjust);
      if (original.status !== 'ISSUED' || original.kind !== 'INVOICE' || !original.issuedAt || !original.number)
        throw new ConflictException('Credit requires an issued original Tax Invoice.');
      if (digest(original.financial) !== original.financialHash) throw new ConflictException('Original invoice snapshot integrity check failed.');
      const existing = await tx.billingInvoice.findUnique({ where: { operationKey } });
      if (existing) {
        if (existing.requestHash !== requestHash) throw new ConflictException('The credit key was used with different details.');
        return this.access.invoice(tx, actor, existing.id);
      }
      const issued = await tx.billingPdf.findUnique({ where: { invoiceId: id }, select: { layout: true } });
      if (supplyOn && record(record(issued?.layout).issuance).supplyOn !== supplyOn)
        throw new ConflictException('The credit must reference the original frozen service supply date.');
      const policy = await this.policy.current(tx);
      const claims: { lineId: string; total: Prisma.Decimal; snapshot: Prisma.InputJsonObject }[] = [];
      for (const input of inputs) {
        const claim = original.claims.find(row => row.id === input.claimId);
        if (!claim) throw new NotFoundException('Original allocation is unavailable.');
        const credited = await tx.billingClaim.findMany({ where: { lineId: claim.lineId,
          invoice: { originalId: id, kind: 'CREDIT_NOTE', status: { in: [...activeBilling] } } }, select: { total: true, snapshot: true } });
        const originalLine = record(claim.snapshot);
        if (credited.some(entry => (record(entry.snapshot).taxEffect ?? 'STATUTORY') !== taxEffect))
          throw new ConflictException('A line cannot mix statutory and commercial-only credit treatment.');
        const left = credited.reduce((sum, entry) => sum.minus(entry.total), commercial ? money(originalLine.net) : D(claim.total));
        const total = money(input.total);
        if (total.gt(left)) throw new ConflictException('Credit exceeds the uncredited original line value.');
        const raw = list(originalLine.gst).map(record);
        const residual = (property: string) => credited.reduce(
          (sum, row) => sum.minus(string(record(row.snapshot)[property]) || '0'), D(string(originalLine[property]) || '0'));
        const taxes = raw.map(part => credited.reduce((sum, row) => {
          const match = list(record(row.snapshot).gst).map(record).find(entry => entry.kind === part.kind);
          return sum.minus(string(match?.amount) || '0');
        }, money(part.amount)));
        const [net, ...gstAmounts] = commercial ? [total] : apportion(total, [residual('net'), ...taxes]);
        const delta = (property: string, precision = 2) => residual(property).mul(total).div(left).toDecimalPlaces(precision).toFixed(precision);
        const snapshot = json({ ...originalLine, quantity: delta('quantity', 6), net: fixed(net), tax: fixed(total.minus(net)), total: fixed(total),
          itemDiscount: delta('itemDiscount'), overallDiscount: delta('overallDiscount'), originalClaimId: claim.id, mode, taxEffect,
          gst: commercial ? [] : raw.map((part, index) => ({ ...part, amount: fixed(gstAmounts[index]) })) });
        claims.push({ lineId: claim.lineId, total, snapshot });
      }
      const prior = record(original.financial);
      const totals = Object.fromEntries(['net', 'tax', 'total', 'itemDiscount', 'overallDiscount'].map(name =>
        [name, fixed(claims.reduce((sum, claim) => sum.plus(string(claim.snapshot[name])), D()))]));
      const roundAdj = await reconcileCreditRounding(tx, id, prior, totals.total);
      const discount = D(totals.itemDiscount).plus(totals.overallDiscount);
      const base = D(totals.net).plus(discount);
      const financial = json({ schemaVersion: 1, currency: 'INR', kind: 'CREDIT_NOTE', method: original.method,
        organization: prior.organization, client: prior.client, address: prior.address, place: prior.place, configuredTerms: prior.configuredTerms,
        lines: claims.map(claim => claim.snapshot), ...totals, ...roundAdj,
        discountPercent: base.gt(0) ? discount.mul(100).div(base).toFixed(4) : '0.0000',
        policyVersion: policy.version, originalNumber: original.number, originalIssuedAt: original.issuedAt,
        mode, taxEffect, reasonCode, reason, publicTerms: reason, supplyOn, annualReturnFiledOn, gstEvidence });
      const row = await tx.billingInvoice.create({ data: { operationKey, requestHash, kind: 'CREDIT_NOTE', method: original.method,
        originalId: id, clientId: original.clientId, creatorId: actor.sub, financial, financialHash: digest(financial),
        claims: { create: claims } }, include: { claims: true } });
      await billingAudit(tx, actor, 'BillingInvoice', row.id, 'CREDIT_DRAFT_CREATED', { originalId: id, financialHash: row.financialHash });
      return row;
    });
  }
}

function day(raw: unknown) { return dateOnly(raw, 'GST evidence date').toISOString().slice(0, 10); }

export function assertCreditWindow(supplyOn: string, annualReturnFiledOn: string | null, now: string) {
  const year = Number(supplyOn.slice(0, 4)), month = Number(supplyOn.slice(5, 7));
  const cutoff = String(year + (month >= 4 ? 1 : 0)) + '-11-30';
  if (supplyOn > now || now > cutoff || (annualReturnFiledOn && now >= annualReturnFiledOn))
    throw new ConflictException('The statutory credit-note filing window is closed or the dates are inconsistent.');
}

export async function applyIssuedCredit(tx: Tx, claims: { lineId: string; total: Prisma.Decimal }[], mode: unknown) {
  for (const claim of claims) {
    await tx.billingAgreementLine.update({ where: { id: claim.lineId },
      data: { billed: { decrement: claim.total }, ...(mode === 'COMMERCIAL_REDUCTION' ? { reduction: { increment: claim.total } } : {}) } });
  }
}
