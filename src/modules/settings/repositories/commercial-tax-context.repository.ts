import type { OrganizationTaxVersion, Prisma } from '../../../generated/prisma/client';
import { gstState } from '../services/organization-settings.service';
import { bad, requiredText } from '../utils/settings-input.util';

export const supplyTypes = ['DOMESTIC', 'EXPORT', 'SEZ'] as const;
export const taxClassifications = ['TAXABLE', 'EXEMPT', 'NIL_RATED', 'ZERO_RATED', 'OUT_OF_SCOPE'] as const;
const unionTax = new Set(['04', '26', '31', '35', '38']);
export type CommercialTaxComponent = { kind: 'CGST' | 'SGST' | 'IGST'; rate: Prisma.Decimal };

export const effectiveTax = (date: Date): Prisma.OrganizationTaxVersionWhereInput => ({
  status: { in: ['PUBLISHED', 'RETIRED'] }, effectiveFrom: { lte: date },
  OR: [{ effectiveTo: null }, { effectiveTo: { gt: date } }],
});

export function commercialTaxContext(input: {
  classification: string; version: OrganizationTaxVersion; supplyKind: typeof supplyTypes[number];
  placeState: unknown; eligibilityReference: unknown;
  organization: { supplierState: string | null; gstin: string | null } | null;
}) {
  const { classification, version, supplyKind, organization } = input;
  const place = supplyKind === 'EXPORT' ? null : gstState(input.placeState);
  if (!organization?.supplierState || (['TAXABLE', 'ZERO_RATED'].includes(classification) && !organization.gstin))
    bad('supplier GST configuration');
  if (!taxClassifications.some(taxClass => classification === taxClass)) bad('tax classification');
  if (classification === 'ZERO_RATED') {
    if (supplyKind === 'DOMESTIC') bad('zero-rated eligibility');
    requiredText(input.eligibilityReference, 'approved zero-rated eligibility reference', 120);
  } else if (supplyKind !== 'DOMESTIC') bad('supported domestic tax scenario');
  const local = place === organization.supplierState;
  if (local && classification === 'TAXABLE' && unionTax.has(place!)) bad('supported SGST jurisdiction');
  const taxes: CommercialTaxComponent[] = classification !== 'TAXABLE' ? [] : local ?
    [{ kind: 'CGST', rate: version.cgst }, { kind: 'SGST', rate: version.sgst }] : [{ kind: 'IGST', rate: version.igst }];
  return { taxes, place, supplierState: organization.supplierState };
}
