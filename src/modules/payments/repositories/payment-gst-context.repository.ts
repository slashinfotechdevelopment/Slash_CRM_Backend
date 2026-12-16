import { ConflictException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { list, record, string } from '../../commercial-documents/utils/document-projection.util';
import { effectiveTax } from '../../settings/repositories/commercial-tax-context.repository';
import { idText } from '../../settings/utils/settings-input.util';
import type { Tx } from '../../settings/services/settings-store.service';
import {
  type AdvanceGstSnapshot,
  type AdvanceTaxability,
  requireServiceSac,
  validateDomesticParties,
} from './payment-advance-gst.repository';
import { D, fixed } from '../utils/payment-values.util';

export async function resolveNonTaxableAdvance(ctx: {
  tx: Tx; amount: Prisma.Decimal; effDate: Date; effStr: string; taxability: AdvanceTaxability;
  profile: Parameters<typeof validateDomesticParties>[0]; client: Parameters<typeof validateDomesticParties>[1];
  agrLine: Record<string, unknown> | null; advFin: Record<string, unknown> | null;
  sacCode?: unknown; taxCodeId?: unknown; description: string; taxEvidence: string | null; anyIndet: boolean;
}): Promise<AdvanceGstSnapshot> {
  if (ctx.anyIndet) throw new ConflictException('Rule 50 indeterminable provisos apply only to TAXABLE advances.');
  validateDomesticParties(ctx.profile, ctx.client, false);
  if (ctx.agrLine && list(ctx.agrLine.gst).some(g => D(string(record(g).rate) || '0').gt(0))) {
    throw new ConflictException(`Advance classification ${ctx.taxability} conflicts with taxable commercial agreement supply.`);
  }
  if (ctx.advFin && D(string(ctx.advFin.tax) || '0').gt(0)) {
    throw new ConflictException(`Advance classification ${ctx.taxability} conflicts with taxable Advance Request.`);
  }
  const expectedClass = ctx.taxability === 'NON_GST' ? 'OUT_OF_SCOPE' : ctx.taxability;
  let resolvedTaxCodeId: string | null = null;
  if (ctx.taxCodeId) {
    const tv = await ctx.tx.organizationTaxVersion.findFirst({
      where: { taxCodeId: idText(ctx.taxCodeId), ...effectiveTax(ctx.effDate) },
      include: { taxCode: true },
    });
    if (!tv || tv.taxCode.classification !== expectedClass || D(tv.igst).gt(0)) {
      throw new ConflictException(`Tax Code must be active and match ${expectedClass} as of ${ctx.effStr}.`);
    }
    resolvedTaxCodeId = tv.taxCodeId;
  } else if (!ctx.agrLine && !ctx.advFin) {
    throw new ConflictException(`${ctx.taxability} advance requires an eligible non-taxable agreement/advance request or matching GST tax code.`);
  }
  if (!ctx.taxEvidence) {
    throw new ConflictException(`Provide documented statutory/exemption evidence in taxEvidence or notes for ${ctx.taxability} advance.`);
  }
  const sacCode = requireServiceSac(ctx.sacCode ?? ctx.agrLine?.sacHsn, ctx.taxability === 'NON_GST');
  return {
    applicable: false, statutorySection: `${ctx.taxability} domestic supply (No GST Receipt Voucher)`,
    taxability: ctx.taxability, indeterminable: false, rateIndeterminable: false, natureIndeterminable: false,
    reverseCharge: false, supplyType: 'NOT_APPLICABLE', supplierGstin: ctx.profile?.gstin ?? null,
    supplierState: ctx.profile?.supplierState ?? null, recipientGstin: ctx.client?.gstin ?? null,
    placeOfSupply: null, sacCode, taxCodeId: resolvedTaxCodeId, effectiveDate: ctx.effStr,
    description: ctx.description, taxEvidence: ctx.taxEvidence, rate: '0.00',
    grossAdvance: fixed(ctx.amount), taxableValue: fixed(ctx.amount), totalTax: '0.00', components: [],
  };
}

export async function resolveTaxableAdvanceRate(ctx: {
  tx: Tx; effDate: Date; rateIndeterminable: boolean; taxCodeId?: unknown;
  agrLine: Record<string, unknown> | null; advFin: Record<string, unknown> | null;
}) {
  if (ctx.rateIndeterminable) {
    if (ctx.taxCodeId) throw new ConflictException('Clear Rule 50 Rate Indeterminable when selecting a specific GST Tax Code.');
    return D('18.00');
  }
  if (ctx.taxCodeId) {
    const tv = await ctx.tx.organizationTaxVersion.findFirst({
      where: { taxCodeId: idText(ctx.taxCodeId), ...effectiveTax(ctx.effDate) },
      include: { taxCode: true },
    });
    if (!tv || tv.taxCode.classification !== 'TAXABLE' || D(tv.igst).lte(0)) {
      throw new ConflictException('Select an active TAXABLE GST Code effective on the payment date.');
    }
    return D(tv.igst);
  }
  if (ctx.advFin) {
    const net = D(string(ctx.advFin.net) || '0');
    const tax = D(string(ctx.advFin.tax) || '0');
    if (net.gt(0) && tax.gt(0)) return tax.mul(100).div(net).toDecimalPlaces(2);
  }
  if (ctx.agrLine) {
    if (ctx.agrLine.taxMode === 'NONE') {
      throw new ConflictException('Cannot apply TAXABLE advance treatment against a non-taxable agreement line without a taxable Tax Code.');
    }
    if (string(ctx.agrLine.taxCodeId)) {
      const tv = await ctx.tx.organizationTaxVersion.findFirst({
        where: { taxCodeId: string(ctx.agrLine.taxCodeId), ...effectiveTax(ctx.effDate) },
        include: { taxCode: true },
      });
      if (tv && tv.taxCode.classification === 'TAXABLE' && D(tv.igst).gt(0)) return D(tv.igst);
    }
    const sumRate = list(ctx.agrLine.gst).reduce<ReturnType<typeof D>>((s, item) => s.plus(D(string(record(item).rate) || '0')), D());
    if (sumRate.gt(0)) return sumRate;
  }
  throw new ConflictException('Specify an effective GST Tax Code, taxable agreement/advance request, or Rule 50 Rate Indeterminable.');
}
