import { ConflictException } from '@nestjs/common';
import { AllocationEventType } from '../../../generated/prisma/enums';
import { list, record, string } from '../../commercial-documents/utils/document-projection.util';
import { bad, requiredText } from '../../settings/utils/settings-input.util';
import type { Tx } from '../../settings/services/settings-store.service';
import { apportion, D, fixed, rounded } from '../utils/payment-values.util';

export const gstinRe = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;
export const serviceSacRe = /^99\d{2,6}$/;
export const unionTax = new Set(['04', '26', '31', '35', '38']);
export const advanceTaxabilities = ['TAXABLE', 'NIL_RATED', 'EXEMPT', 'NON_GST'] as const;
export type AdvanceTaxability = typeof advanceTaxabilities[number];

export type GstComponent = { kind: 'CGST' | 'SGST' | 'IGST'; rate: string; amount: string };

export type AdvanceGstSnapshot = {
  applicable: boolean;
  statutorySection: string;
  taxability: AdvanceTaxability;
  indeterminable: boolean;
  rateIndeterminable: boolean;
  natureIndeterminable: boolean;
  reverseCharge: boolean;
  supplyType: 'INTRA_STATE' | 'INTER_STATE' | 'NOT_APPLICABLE';
  supplierGstin: string | null;
  supplierState: string | null;
  recipientGstin: string | null;
  placeOfSupply: string | null;
  sacCode: string | null;
  taxCodeId: string | null;
  effectiveDate: string;
  description: string;
  taxEvidence: string | null;
  rate: string;
  grossAdvance: string;
  taxableValue: string;
  totalTax: string;
  components: GstComponent[];
};

export type AdvanceUtilizationState = {
  utilizedGross: ReturnType<typeof D>;
  utilizedTotalTax: ReturnType<typeof D>;
  utilizedComponents: ReturnType<typeof D>[];
  invoicedCreditGross: ReturnType<typeof D>;
  nonVoucherRefundedGross: ReturnType<typeof D>;
  perInvoiceNet: Map<string, { gross: ReturnType<typeof D>; totalTax: ReturnType<typeof D>; components: ReturnType<typeof D>[] }>;
};

export function isIndiaCountry(country: unknown): boolean {
  const c = String(country ?? '').trim().toUpperCase();
  return c === 'IN' || c === 'INDIA';
}

export function validateDomesticParties(
  profile: {
    gstin: string | null;
    supplierState: string | null;
    legalName?: string | null;
    displayName?: string | null;
    authorizedContact?: string | null;
    addresses?: { line1: string; city: string; country: string }[];
  } | null,
  client: {
    gstin: string | null;
    addresses?: { line1: string; city: string; country: string }[];
  } | null,
  requireRule50: boolean,
) {
  if (!client) throw new ConflictException('Client record is required for advance GST evaluation.');
  if (client.gstin && !gstinRe.test(client.gstin)) bad('Client GSTIN');
  const clientAddr = client.addresses?.[0];
  if (requireRule50) {
    if (!profile?.gstin || !gstinRe.test(profile.gstin) || !profile.supplierState || profile.gstin.slice(0, 2) !== profile.supplierState) {
      throw new ConflictException('Organization GSTIN and supplier state must be valid for domestic GST Receipt Voucher issuance.');
    }
    if (!String(profile.legalName || profile.displayName || '').trim() || !String(profile.authorizedContact || '').trim()) {
      throw new ConflictException('Organization legal name and authorized signatory are mandatory for CGST Rule 50 Receipt Vouchers.');
    }
    const orgAddr = profile.addresses?.[0];
    if (!orgAddr?.line1 || !orgAddr?.city || !isIndiaCountry(orgAddr.country)) {
      throw new ConflictException('Registered domestic Indian organization address is mandatory for CGST Rule 50 Receipt Vouchers.');
    }
    if (!clientAddr?.line1 || !clientAddr?.city || !isIndiaCountry(clientAddr.country)) {
      throw new ConflictException('Active domestic Indian Client billing address is mandatory for verified INR service Receipt Vouchers.');
    }
  } else if (clientAddr && !isIndiaCountry(clientAddr.country)) {
    throw new ConflictException('Only domestic INR Indian service supplies are supported.');
  }
}

export function requireServiceSac(raw: unknown, allowEmpty = false): string | null {
  if ((raw === undefined || raw === null || String(raw).trim() === '') && allowEmpty) return null;
  const code = requiredText(raw, 'domestic service SAC code', 8, /^\d{4,8}$/);
  if (!serviceSacRe.test(code)) {
    throw new ConflictException(`SAC code ${code} is invalid; Phase 13 supports domestic services (SAC starting with 99) only.`);
  }
  return code;
}

export const decimalFloor = (value: ReturnType<typeof D>) => value.gt(0) ? value : D();

export async function loadAdvanceUtilizationState(
  tx: Tx,
  payment: { id: string; gstAdvanceSnapshot: unknown },
): Promise<AdvanceUtilizationState> {
  const gst = record(payment.gstAdvanceSnapshot);
  const compCount = list(gst.components).length;
  const zeroComps = () => Array.from({ length: compCount }, () => D());

  const [allocs, refunds] = await Promise.all([
    tx.paymentAllocation.findMany({
      where: { paymentId: payment.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { invoiceId: true, eventType: true, amount: true, gstAdjustmentSnapshot: true, createdAt: true },
    }),
    tx.paymentRefund.findMany({
      where: { paymentId: payment.id, status: 'DISBURSED' },
      select: { amount: true, snapshot: true, confirmedAt: true, createdAt: true },
    }),
  ]);

  let utilizedGross = D();
  let utilizedTotalTax = D();
  let invoicedCreditGross = D();
  let nonVoucherRefundedGross = D();
  const utilizedComponents = zeroComps();
  const perInvoiceNet = new Map<string, { gross: ReturnType<typeof D>; totalTax: ReturnType<typeof D>; components: ReturnType<typeof D>[] }>();

  const ledger = [
    ...allocs.map(allocation => ({ at: allocation.createdAt, allocation })),
    ...refunds.map(refund => ({ at: refund.confirmedAt ?? refund.createdAt, refund })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const event of ledger) {
    if ('refund' in event) {
      const { amount, snapshot } = event.refund;
      const refundGst = record(record(snapshot).refundGst);
      if (!Object.keys(refundGst).length) {
        nonVoucherRefundedGross = nonVoucherRefundedGross.plus(amount);
        invoicedCreditGross = decimalFloor(invoicedCreditGross.minus(amount));
        continue;
      }
      utilizedGross = utilizedGross.plus(amount);
      utilizedTotalTax = utilizedTotalTax.plus(D(string(refundGst.totalTax) || '0'));
      const components = list(refundGst.components);
      for (let i = 0; i < compCount; i++) utilizedComponents[i] = utilizedComponents[i].plus(D(string(record(components[i]).amount) || '0'));
      continue;
    }
    const a = event.allocation;
    const snap = record(a.gstAdjustmentSnapshot);
    const invEntry = perInvoiceNet.get(a.invoiceId) ?? { gross: D(), totalTax: D(), components: zeroComps() };
    const snapComps = list(snap.components).map(c => D(string(record(c).amount) || '0'));
    const taxAmt = D(string(snap.taxAdjusted) || '0');
    if (a.eventType === AllocationEventType.ADVANCE_APPLY) {
      utilizedGross = utilizedGross.plus(a.amount);
      invoicedCreditGross = decimalFloor(invoicedCreditGross.minus(a.amount));
      utilizedTotalTax = utilizedTotalTax.plus(taxAmt);
      invEntry.gross = invEntry.gross.plus(a.amount);
      invEntry.totalTax = invEntry.totalTax.plus(taxAmt);
      for (let i = 0; i < compCount; i++) {
        const part = snapComps[i] ?? D();
        utilizedComponents[i] = utilizedComponents[i].plus(part);
        invEntry.components[i] = invEntry.components[i].plus(part);
      }
    } else if (a.eventType === AllocationEventType.ADVANCE_UNAPPLY) {
      utilizedGross = utilizedGross.minus(a.amount);
      utilizedTotalTax = utilizedTotalTax.minus(taxAmt);
      invEntry.gross = invEntry.gross.minus(a.amount);
      invEntry.totalTax = invEntry.totalTax.minus(taxAmt);
      for (let i = 0; i < compCount; i++) {
        const part = snapComps[i] ?? D();
        utilizedComponents[i] = utilizedComponents[i].minus(part);
        invEntry.components[i] = invEntry.components[i].minus(part);
      }
      invoicedCreditGross = invoicedCreditGross.plus(a.amount);
    }
    perInvoiceNet.set(a.invoiceId, invEntry);
  }

  return { utilizedGross, utilizedTotalTax, utilizedComponents, invoicedCreditGross, nonVoucherRefundedGross, perInvoiceNet };
}

export function computeCumulativeTaxDelta(
  origGross: ReturnType<typeof D>,
  origTotalTax: ReturnType<typeof D>,
  origCompAmts: ReturnType<typeof D>[],
  priorUtilizedGross: ReturnType<typeof D>,
  priorUtilizedTax: ReturnType<typeof D>,
  priorUtilizedComps: ReturnType<typeof D>[],
  deltaGross: ReturnType<typeof D>,
) {
  const newCumGross = priorUtilizedGross.plus(deltaGross);
  if (newCumGross.gt(origGross)) {
    throw new ConflictException(`Cumulative advance utilization INR ${fixed(newCumGross)} exceeds original advance INR ${fixed(origGross)}.`);
  }
  const remTotalTax = origTotalTax.minus(priorUtilizedTax).gt(0) ? origTotalTax.minus(priorUtilizedTax) : D();
  const targetCumTax = newCumGross.gte(origGross) ? origTotalTax : rounded(origTotalTax.mul(newCumGross).div(origGross));
  let deltaTax = targetCumTax.minus(priorUtilizedTax);
  if (deltaTax.lt(0)) deltaTax = D();
  if (deltaTax.gt(remTotalTax)) deltaTax = remTotalTax;
  if (deltaTax.gt(deltaGross)) deltaTax = deltaGross;

  const cumTaxAfter = priorUtilizedTax.plus(deltaTax);
  const idealCumComps = origCompAmts.length ? apportion(cumTaxAfter, origCompAmts) : [];
  const remComps = origCompAmts.map((orig, idx) => {
    const r = orig.minus(priorUtilizedComps[idx] ?? D());
    return r.gt(0) ? r : D();
  });
  const deltaComps = origCompAmts.map((_, idx) => {
    let v = (idealCumComps[idx] ?? D()).minus(priorUtilizedComps[idx] ?? D());
    if (v.lt(0)) v = D();
    if (v.gt(remComps[idx])) v = remComps[idx];
    return v;
  });

  rebalanceComponentPaise(deltaComps, deltaTax, remComps);
  return { deltaTax, deltaTaxable: deltaGross.minus(deltaTax), deltaComps };
}

export function computeReleaseTaxDelta(
  invNetGross: ReturnType<typeof D>,
  invNetTax: ReturnType<typeof D>,
  invNetComps: ReturnType<typeof D>[],
  releaseGross: ReturnType<typeof D>,
) {
  if (invNetGross.lte(0) || invNetTax.lte(0)) {
    return { releaseTax: D(), releaseTaxable: releaseGross, releaseComps: invNetComps.map(() => D()) };
  }
  const remainingAfter = invNetGross.minus(releaseGross);
  if (remainingAfter.lte(0)) {
    return { releaseTax: invNetTax, releaseTaxable: releaseGross.minus(invNetTax), releaseComps: invNetComps.map(c => (c.gt(0) ? c : D())) };
  }
  const targetRemTax = rounded(invNetTax.mul(remainingAfter).div(invNetGross));
  let releaseTax = invNetTax.minus(targetRemTax);
  if (releaseTax.lt(0)) releaseTax = D();
  if (releaseTax.gt(invNetTax)) releaseTax = invNetTax;
  if (releaseTax.gt(releaseGross)) releaseTax = releaseGross;

  const releaseComps = invNetComps.length ? apportion(releaseTax, invNetComps) : [];
  const clamped = releaseComps.map((v, idx) => (v.gt(invNetComps[idx]) ? invNetComps[idx] : v.lt(0) ? D() : v));
  rebalanceComponentPaise(clamped, releaseTax, invNetComps);
  return { releaseTax, releaseTaxable: releaseGross.minus(releaseTax), releaseComps: clamped };
}

function rebalanceComponentPaise(
  comps: ReturnType<typeof D>[],
  targetTotal: ReturnType<typeof D>,
  caps: ReturnType<typeof D>[],
) {
  if (!comps.length) return;
  const paise = D('0.01');
  let diff = targetTotal.minus(comps.reduce((s, c) => s.plus(c), D()));
  let guard = 0;
  while (!diff.eq(0) && guard++ < 500) {
    if (diff.gt(0)) {
      const idx = comps.findIndex((c, i) => c.plus(paise).lte(caps[i]));
      if (idx < 0) break;
      comps[idx] = comps[idx].plus(paise);
      diff = diff.minus(paise);
    } else {
      const idx = comps.findIndex(c => c.gte(paise));
      if (idx < 0) break;
      comps[idx] = comps[idx].minus(paise);
      diff = diff.plus(paise);
    }
  }
}
