import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { PaymentKind } from '../../../generated/prisma/enums';
import { list, record, string } from '../../commercial-documents/utils/document-projection.util';
import { gstState } from '../../settings/services/organization-settings.service';
import { bad, choice, idText, nullableText, optionalBool, requiredText } from '../../settings/utils/settings-input.util';
import type { Tx } from '../../settings/services/settings-store.service';
import { istDateStr, istDateValue } from '../guards/financial-periods.guard';
import { resolveNonTaxableAdvance, resolveTaxableAdvanceRate } from '../repositories/payment-gst-context.repository';
import {
  advanceTaxabilities,
  type AdvanceGstSnapshot,
  type AdvanceTaxability,
  type AdvanceUtilizationState,
  computeCumulativeTaxDelta,
  decimalFloor,
  computeReleaseTaxDelta,
  type GstComponent,
  loadAdvanceUtilizationState,
  requireServiceSac,
  unionTax,
  validateDomesticParties,
} from '../repositories/payment-advance-gst.repository';
import { apportion, D, fixed, inr, json } from '../utils/payment-values.util';

export { advanceTaxabilities, loadAdvanceUtilizationState };
export type { AdvanceGstSnapshot, AdvanceTaxability, AdvanceUtilizationState, GstComponent };

@Injectable()
export class PaymentGstService {
  async resolveAdvanceGst(tx: Tx, params: {
    clientId: string;
    kind: PaymentKind;
    currency?: unknown;
    amount: Prisma.Decimal;
    effectiveDate?: Date | string;
    agreementId?: string | null;
    advanceRequestId?: string | null;
    taxability?: unknown;
    placeOfSupply?: unknown;
    sacCode?: unknown;
    taxCodeId?: unknown;
    indeterminable?: unknown;
    rateIndeterminable?: unknown;
    natureIndeterminable?: unknown;
    reverseCharge?: unknown;
    description?: unknown;
    taxEvidence?: unknown;
    notes?: unknown;
  }): Promise<AdvanceGstSnapshot | null> {
    if (params.currency !== undefined) inr(params.currency);
    const legacyIndet = params.indeterminable !== undefined ? optionalBool(params.indeterminable) : false;
    const rateIndeterminable = (params.rateIndeterminable !== undefined ? optionalBool(params.rateIndeterminable) : false) || legacyIndet;
    const natureIndeterminable = (params.natureIndeterminable !== undefined ? optionalBool(params.natureIndeterminable) : false) || legacyIndet;
    const reverseCharge = params.reverseCharge !== undefined ? optionalBool(params.reverseCharge) : false;

    if (params.kind !== PaymentKind.ADVANCE_RECEIPT) {
      if ((params.taxability && String(params.taxability) !== 'INVOICE_PAYMENT') || rateIndeterminable || natureIndeterminable || reverseCharge || params.taxCodeId) {
        throw new ConflictException('Advance GST taxability, Rule 50 flags, and advance tax codes apply only to ADVANCE_RECEIPT payments.');
      }
      return null;
    }
    if (params.taxability === 'INVOICE_PAYMENT') {
      throw new ConflictException('Incompatible classification: an ADVANCE_RECEIPT cannot use INVOICE_PAYMENT tax treatment.');
    }
    if (reverseCharge) {
      throw new ConflictException('Reverse-charge advances are unsupported; Phase 13 supports domestic forward-charge INR services only.');
    }

    const effDate = params.effectiveDate instanceof Date
      ? params.effectiveDate
      : params.effectiveDate
        ? istDateValue(String(params.effectiveDate))
        : new Date();
    const effStr = istDateStr(effDate);
    const taxability: AdvanceTaxability = params.taxability
      ? choice(params.taxability, advanceTaxabilities, 'advance GST treatment')
      : 'TAXABLE';

    const [profile, client, advReq, agreement] = await Promise.all([
      tx.organizationProfile.findUnique({
        where: { id: 1 },
        select: { gstin: true, supplierState: true, legalName: true, displayName: true, authorizedContact: true, addresses: { where: { kind: 'REGISTERED' }, take: 1, select: { line1: true, city: true, country: true } } },
      }),
      tx.client.findUnique({
        where: { id: params.clientId },
        select: { gstin: true, addresses: { where: { deletedAt: null, status: 'ACTIVE', billing: true }, orderBy: [{ defaultBilling: 'desc' }, { createdAt: 'asc' }], take: 1, select: { line1: true, city: true, country: true } } },
      }),
      params.advanceRequestId ? tx.billingInvoice.findUnique({ where: { id: idText(params.advanceRequestId) }, select: { financial: true } }) : null,
      params.agreementId ? tx.billingAgreement.findUnique({ where: { id: idText(params.agreementId) }, include: { lines: { take: 1, orderBy: { lineKey: 'asc' } } } }) : null,
    ]);

    const advFin = advReq ? record(advReq.financial) : null;
    const agrLine = agreement?.lines[0] ? record(agreement.lines[0].snapshot) : null;
    const derivedDesc = string(agrLine?.description) || string(record(list(advFin?.items)[0]).description);
    const description = params.description
      ? requiredText(params.description, 'service advance description', 500)
      : requiredText(derivedDesc, 'service advance description', 500);
    const taxEvidence = nullableText(params.taxEvidence ?? params.notes, 'GST classification evidence', 500) ?? null;

    if (taxability !== 'TAXABLE') {
      return resolveNonTaxableAdvance({
        tx, amount: params.amount, effDate, effStr, taxability, profile, client, agrLine, advFin,
        sacCode: params.sacCode, taxCodeId: params.taxCodeId, description, taxEvidence,
        anyIndet: rateIndeterminable || natureIndeterminable,
      });
    }

    validateDomesticParties(profile, client, true);
    if (!profile?.supplierState) bad('supplier GST state');
    const sacCode = requireServiceSac(params.sacCode ?? agrLine?.sacHsn ?? (natureIndeterminable ? '998314' : undefined))!;

    if (!natureIndeterminable && !params.placeOfSupply && !advFin?.place && !client?.gstin) {
      throw new ConflictException('Specify Place of Supply or confirm Client GSTIN, or mark Nature Indeterminable under CGST Rule 50.');
    }
    const placeRaw = params.placeOfSupply ?? advFin?.place ?? client?.gstin?.slice(0, 2);
    const placeState = natureIndeterminable ? 'INTER_INDETERMINABLE' : gstState(placeRaw);
    if (!natureIndeterminable && advFin?.place && params.placeOfSupply && String(advFin.place) !== placeState) {
      throw new ConflictException('Place of Supply conflicts with the linked Advance Request.');
    }

    const ratePct = await resolveTaxableAdvanceRate({
      tx, effDate, rateIndeterminable, taxCodeId: params.taxCodeId, agrLine, advFin,
    });
    const isIntra = !natureIndeterminable && profile.supplierState === placeState;
    if (isIntra && unionTax.has(placeState)) {
      throw new ConflictException('Intra-territory UTGST supplies are unsupported; only CGST+SGST and IGST services are supported.');
    }
    const supplyType = isIntra ? 'INTRA_STATE' : 'INTER_STATE';
    const totalTax = D(params.amount).mul(ratePct).div(D(100).plus(ratePct)).toDecimalPlaces(2);
    const taxableValue = D(params.amount).minus(totalTax);

    let components: GstComponent[];
    if (isIntra) {
      const halfRate = ratePct.div(2);
      const split = apportion(totalTax, [halfRate, halfRate]);
      components = [
        { kind: 'CGST', rate: fixed(halfRate), amount: fixed(split[0]) },
        { kind: 'SGST', rate: fixed(halfRate), amount: fixed(split[1]) },
      ];
    } else {
      components = [{ kind: 'IGST', rate: fixed(ratePct), amount: fixed(totalTax) }];
    }

    const statutorySection = rateIndeterminable && natureIndeterminable
      ? 'CGST Sec 13(2)(b), Sec 31(3)(d) & Rule 50 Proviso (i)+(ii) (18% IGST)'
      : rateIndeterminable
        ? 'CGST Sec 13(2)(b), Sec 31(3)(d) & Rule 50 Proviso (i) (Rate indeterminable -> 18%)'
        : natureIndeterminable
          ? 'CGST Sec 13(2)(b), Sec 31(3)(d) & Rule 50 Proviso (ii) (Nature indeterminable -> IGST)'
          : 'CGST Sec 13(2)(b), Sec 31(3)(d) & Rule 50';

    return {
      applicable: true, statutorySection, taxability: 'TAXABLE',
      indeterminable: rateIndeterminable || natureIndeterminable,
      rateIndeterminable, natureIndeterminable, reverseCharge: false, supplyType,
      supplierGstin: profile.gstin, supplierState: profile.supplierState,
      recipientGstin: client?.gstin ?? null,
      placeOfSupply: isIntra ? profile.supplierState : (natureIndeterminable ? '97-Indeterminable' : placeState),
      sacCode, taxCodeId: params.taxCodeId ? idText(params.taxCodeId) : (string(agrLine?.taxCodeId) || null),
      effectiveDate: effStr, description, taxEvidence, rate: fixed(ratePct),
      grossAdvance: fixed(params.amount), taxableValue: fixed(taxableValue), totalTax: fixed(totalTax), components,
    };
  }

  buildAllocationAdjustment(
    payment: { id: string; kind: string; amount: Prisma.Decimal; gstAdvanceSnapshot: unknown },
    invoice: { id: string; kind: string; number: string | null },
    allocateAmt: Prisma.Decimal,
    voucherRef?: { number: string; issuedAt: Date } | null,
    utilState?: AdvanceUtilizationState,
  ) {
    const gst = record(payment.gstAdvanceSnapshot);
    if (payment.kind !== PaymentKind.ADVANCE_RECEIPT || gst.applicable !== true) return null;
    if (!['INVOICE', 'DEBIT_NOTE'].includes(invoice.kind)) return null;
    const origGross = D(payment.amount);
    const origTotalTax = D(string(gst.totalTax) || '0');
    const comps = list(gst.components).map(c => record(c));
    const origCompAmts = comps.map(c => D(string(c.amount) || '0'));
    const priorGross = utilState?.utilizedGross ?? D();
    const priorTax = utilState?.utilizedTotalTax ?? D();
    const priorComps = utilState?.utilizedComponents ?? comps.map(() => D());

    const { deltaTax, deltaTaxable, deltaComps } = computeCumulativeTaxDelta(
      origGross, origTotalTax, origCompAmts, priorGross, priorTax, priorComps, allocateAmt,
    );
    if (utilState) {
      utilState.utilizedGross = priorGross.plus(allocateAmt);
      utilState.invoicedCreditGross = decimalFloor(utilState.invoicedCreditGross.minus(allocateAmt));
      utilState.utilizedTotalTax = priorTax.plus(deltaTax);
      for (let i = 0; i < comps.length; i++) {
        utilState.utilizedComponents[i] = (utilState.utilizedComponents[i] ?? D()).plus(deltaComps[i] ?? D());
      }
      const inv = utilState.perInvoiceNet.get(invoice.id) ?? { gross: D(), totalTax: D(), components: comps.map(() => D()) };
      inv.gross = inv.gross.plus(allocateAmt);
      inv.totalTax = inv.totalTax.plus(deltaTax);
      for (let i = 0; i < comps.length; i++) inv.components[i] = inv.components[i].plus(deltaComps[i] ?? D());
      utilState.perInvoiceNet.set(invoice.id, inv);
    }
    return json({
      direction: 'APPLY',
      note: 'Advance GST already accounted under Receipt Voucher; adjusted against Tax Invoice without duplicate GST liability',
      receiptVoucherNumber: voucherRef?.number ?? null,
      receiptVoucherDate: voucherRef?.issuedAt?.toISOString() ?? null,
      appliedInvoiceNumber: invoice.number,
      grossApplied: fixed(allocateAmt),
      taxableValueAdjusted: fixed(deltaTaxable),
      taxAdjusted: fixed(deltaTax),
      components: comps.map((c, idx) => ({ kind: string(c.kind), rate: string(c.rate), amount: fixed(deltaComps[idx] ?? D()) })),
    });
  }

  buildAllocationRelease(
    payment: { id: string; kind: string; amount: Prisma.Decimal; gstAdvanceSnapshot: unknown },
    invoice: { id: string; number: string | null },
    releaseAmt: Prisma.Decimal,
    utilState?: AdvanceUtilizationState,
    releaseCause: 'MANUAL_RELEASE' | 'CREDIT_NOTE' | 'REVERSAL_OR_BOUNCE' = 'MANUAL_RELEASE',
  ) {
    const gst = record(payment.gstAdvanceSnapshot);
    if (payment.kind !== PaymentKind.ADVANCE_RECEIPT || gst.applicable !== true) return null;
    const comps = list(gst.components).map(c => record(c));
    const inv = utilState?.perInvoiceNet.get(invoice.id);
    if (!inv || inv.gross.lte(0)) return null;

    const { releaseTax, releaseTaxable, releaseComps } = computeReleaseTaxDelta(inv.gross, inv.totalTax, inv.components, releaseAmt);
    if (utilState) {
      utilState.utilizedGross = utilState.utilizedGross.minus(releaseAmt);
      utilState.utilizedTotalTax = utilState.utilizedTotalTax.minus(releaseTax);
      for (let i = 0; i < comps.length; i++) {
        utilState.utilizedComponents[i] = utilState.utilizedComponents[i].minus(releaseComps[i] ?? D());
        inv.components[i] = inv.components[i].minus(releaseComps[i] ?? D());
      }
      inv.gross = inv.gross.minus(releaseAmt);
      inv.totalTax = inv.totalTax.minus(releaseTax);
      utilState.invoicedCreditGross = utilState.invoicedCreditGross.plus(releaseAmt);
    }
    return json({
      direction: 'RELEASE', releaseCause, appliedInvoiceNumber: invoice.number,
      grossReleased: fixed(releaseAmt), taxableValueAdjusted: fixed(releaseTaxable), taxAdjusted: fixed(releaseTax),
      components: comps.map((c, idx) => ({ kind: string(c.kind), rate: string(c.rate), amount: fixed(releaseComps[idx] ?? D()) })),
    });
  }

  buildRefundVoucherGst(
    payment: { kind?: string; amount: Prisma.Decimal; gstAdvanceSnapshot: unknown },
    refundAmt: Prisma.Decimal,
    originalVoucher: { number: string; issuedAt: Date } | null,
    utilState?: AdvanceUtilizationState,
  ) {
    const gst = record(payment.gstAdvanceSnapshot);
    if (payment.kind && payment.kind !== PaymentKind.ADVANCE_RECEIPT) return null;
    if (gst.applicable !== true || !originalVoucher?.number || !originalVoucher?.issuedAt) return null;

    const origGross = D(payment.amount);
    const origTotalTax = D(string(gst.totalTax) || '0');
    const comps = list(gst.components).map(c => record(c));
    const origCompAmts = comps.map(c => D(string(c.amount) || '0'));

    if (utilState) {
      const eligibleVoucherGross = origGross.minus(utilState.utilizedGross).minus(utilState.invoicedCreditGross).minus(utilState.nonVoucherRefundedGross);
      if (eligibleVoucherGross.lte(0)) return null;
      if (refundAmt.gt(eligibleVoucherGross)) {
        throw new ConflictException(`Only INR ${fixed(eligibleVoucherGross)} of un-invoiced taxable advance remains eligible for a GST Refund Voucher; split the refund separately from proceeds released from issued invoices.`);
      }
    }

    const priorGross = utilState?.utilizedGross ?? D();
    const priorTax = utilState?.utilizedTotalTax ?? D();
    const priorComps = utilState?.utilizedComponents ?? comps.map(() => D());
    const { deltaTax, deltaTaxable, deltaComps } = computeCumulativeTaxDelta(
      origGross, origTotalTax, origCompAmts, priorGross, priorTax, priorComps, refundAmt,
    );
    return json({
      statutorySection: 'CGST Section 31(3)(e) & Rule 51 Refund Voucher',
      originalReceiptVoucherNumber: originalVoucher.number,
      originalReceiptVoucherDate: originalVoucher.issuedAt.toISOString(),
      supplierGstin: string(gst.supplierGstin), supplierState: string(gst.supplierState),
      recipientGstin: string(gst.recipientGstin) || null, placeOfSupply: string(gst.placeOfSupply),
      sacCode: string(gst.sacCode), description: string(gst.description), rate: string(gst.rate),
      reverseCharge: false, grossRefund: fixed(refundAmt),
      taxableValue: fixed(deltaTaxable), totalTax: fixed(deltaTax),
      components: comps.map((c, idx) => ({ kind: string(c.kind), rate: string(c.rate), amount: fixed(deltaComps[idx] ?? D()) })),
    });
  }
}
