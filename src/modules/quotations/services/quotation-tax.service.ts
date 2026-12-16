import type { OrganizationTaxCode, OrganizationTaxVersion } from '../../../generated/prisma/client';
import { commercialTaxContext, effectiveTax, supplyTypes as supplyKinds } from '../../settings/repositories/commercial-tax-context.repository';
import { gstState } from '../../settings/services/organization-settings.service';
import { bad, choice, requiredText } from '../../settings/utils/settings-input.util';
import type { Tx } from '../../settings/services/settings-store.service';
import type { Tax } from '../utils/quotation-calculation.util';

export const taxModes = ['NONE', 'INCLUSIVE', 'EXCLUSIVE'] as const;

type Code = Pick<OrganizationTaxCode, 'id' | 'code' | 'classification'>;
interface TaxContext {
  date: Date;
  currency: string;
  placeState: string | null;
  supplyKind: typeof supplyKinds[number];
  eligibilityReference: string | null;
  organization: { supplierState: string | null; gstin: string | null } | null;
}


export class QuotationTaxService {
  constructor(private readonly tx: Tx, private readonly context: TaxContext) {}

  async resolve(codeId: string | null, mode: Tax['mode'], rateHint?: string | null) {
    if (!codeId && !rateHint) {
      if (mode !== 'NONE' || this.context.supplyKind !== 'DOMESTIC') bad('effective tax code');
      return { versionId: null, codeId: null, mode, classification: 'OUT_OF_SCOPE', components: [] };
    }
    const pool = await this.tx.organizationTaxVersion.findMany({
      where: { ...effectiveTax(this.context.date), ...(codeId ? { taxCodeId: codeId } : {
        igst: rateHint!, taxCode: { classification: 'TAXABLE' },
      }) },
      include: { taxCode: true }, take: 2,
    });
    if (pool.length !== 1) bad('unique effective tax version for this quotation date');
    const version = pool[0];
    return { versionId: version.id, codeId: version.taxCode.id,
      supplierState: this.context.organization?.supplierState ?? null, supplierGstin: this.context.organization?.gstin ?? null,
      placeState: this.context.placeState, supplyKind: this.context.supplyKind,
      ...this.components(version.taxCode, version, mode) };
  }

  private components(code: Code, version: OrganizationTaxVersion, mode: Tax['mode']): Tax {
    const { classification } = code;
    const { taxes } = commercialTaxContext({ ...this.context, classification, version });
    if (classification !== 'TAXABLE') {
      if (mode !== 'NONE' || !version.igst.isZero()) bad('tax treatment for a non-taxable classification');
      return { classification, mode, components: [] };
    }
    if (mode === 'NONE' || this.context.currency !== 'INR' ||
        !version.igst.eq(version.cgst.plus(version.sgst)) || version.cgst.lte(0) || version.sgst.lte(0))
      bad('supported CGST/SGST or IGST configuration');
    return { classification, mode, components: taxes.map(component => ({ ...component, rate: component.rate.toFixed(4) })) };
  }
}

export function readSupply(body: Record<string, unknown>) {
  const supplyKind = body.supplyKind === undefined ? 'DOMESTIC' : choice(body.supplyKind, supplyKinds, 'supply type');
  return { supplyKind, placeState: body.placeState == null ? null : gstState(body.placeState),
    eligibilityReference: body.eligibilityReference == null || body.eligibilityReference === '' ? null :
      requiredText(body.eligibilityReference, 'zero-rated eligibility reference', 120) };
}
