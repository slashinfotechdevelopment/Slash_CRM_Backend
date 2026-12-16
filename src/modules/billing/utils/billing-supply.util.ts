import { ConflictException } from '@nestjs/common';
import type { BillingKind } from '../../../generated/prisma/enums';
import { effectiveTax } from '../../settings/repositories/commercial-tax-context.repository';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import type { Tx } from '../../settings/services/settings-store.service';
import { previewDay } from '../../settings/documents/services/document-numbering.service';
import { dateOnly, object, requiredText } from '../../settings/utils/settings-input.util';

export function issuedSupply(kind: BillingKind, input: unknown, issuedAt: Date) {
  if (kind !== 'INVOICE' && kind !== 'BILL_OF_SUPPLY') return null;
  const source = object(input, ['supplyOn', 'evidence']);
  const date = dateOnly(source.supplyOn, 'ordinary domestic service supply date');
  const issueOn = dateOnly(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit',
    day: '2-digit' }).format(issuedAt), 'issuance business date');
  if (kind === 'INVOICE' && issueOn.getTime() - date.getTime() > 30 * 86400000)
    throw new ConflictException('The ordinary service invoice falls outside the 30-day issue window.');
  return { basis: 'ORDINARY_DOMESTIC_SERVICE', supplyOn: previewDay(date.toISOString().slice(0, 10)),
    evidence: requiredText(source.evidence, 'documented statutory issuance eligibility', 1000) };
}

export async function requireEffectiveSupplyTax(tx: Tx, issuance: NonNullable<ReturnType<typeof issuedSupply>>, claims: { snapshot: unknown }[]) {
  const versionIds = [...new Set(claims.map(claim => string(record(record(claim.snapshot).taxTreatment).versionId)))];
  const supplyDate = dateOnly(issuance.supplyOn, 'supply date');
  if (!versionIds.length || versionIds.includes('') || await tx.organizationTaxVersion.count({ where: {
    id: { in: versionIds }, ...effectiveTax(supplyDate),
  } }) !== versionIds.length)
    throw new ConflictException('The approved tax treatment is outside its effective supply dates.');
}