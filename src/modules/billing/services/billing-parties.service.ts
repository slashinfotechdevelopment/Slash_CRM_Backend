import { ConflictException, Injectable } from '@nestjs/common';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import type { BillingKind } from '../../../generated/prisma/enums';
import { gstState } from '../../settings/services/organization-settings.service';
import { bad, idText } from '../../settings/utils/settings-input.util';
import type { Tx } from '../../settings/services/settings-store.service';
import { statutory } from '../utils/billing-values.util';

const gstin = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;
const addressSelect = { line1: true, line2: true, city: true, state: true, postalCode: true, country: true } as const;

@Injectable()
export class BillingPartiesService {
  async resolve(tx: Tx, clientId: string, inputAddress: unknown, rawPlace: unknown, kind: BillingKind) {
    const place = gstState(rawPlace);
    const [client, profile] = await Promise.all([
      tx.client.findUnique({ where: { id: clientId }, select: { id: true, displayName: true, legalName: true, individualName: true, gstin: true,
        addresses: { where: { deletedAt: null, status: 'ACTIVE', billing: true,
          ...(inputAddress ? { id: idText(inputAddress) } : { defaultBilling: true }) },
        select: { id: true, ...addressSelect }, take: 2 } } }),
      tx.organizationProfile.findUnique({ where: { id: 1 }, select: { id: true, version: true,
        displayName: true, legalName: true, gstin: true, supplierState: true, authorizedContact: true, authorizedRole: true,
        addresses: { where: { kind: 'REGISTERED' }, select: {
          line1: true, line2: true, city: true, region: true, postalCode: true, country: true } },
        finance: { select: { currency: true, defaultTerms: { select: { name: true, description: true, status: true } } } } } }),
    ]);
    const address = client?.addresses[0];
    if (!client || !address || !profile || !profile.addresses.length ||
        profile.finance?.currency !== 'INR' || !profile.legalName ||
        !profile.supplierState || !/^(INDIA|IN)$/i.test(address.country) || profile.addresses[0].country !== 'IN')
      throw new ConflictException('Configure a registered Indian seller and a Client billing address.');
    if (client.gstin && (!gstin.test(client.gstin) || client.gstin.slice(0, 2) !== place)) bad('Client GST registration and place of supply');
    if (statutory(kind) && (!profile.gstin || !gstin.test(profile.gstin) || profile.gstin.slice(0, 2) !== profile.supplierState ||
      !address.state || !address.postalCode || !profile.authorizedContact))
      throw new ConflictException('The GST registration, billing address or signatory is incomplete.');
    const { addresses, finance, ...organization } = profile;
    return { organization: { ...organization, addresses }, client: { id: client.id, displayName: client.displayName,
      legalName: client.legalName || client.individualName || client.displayName, gstin: client.gstin },
    address, place, configuredTerms: finance.defaultTerms?.status === 'ACTIVE' ?
      { name: finance.defaultTerms.name, description: finance.defaultTerms.description } : null };
  }
}

export function assertLineTax(line: unknown, parties: Awaited<ReturnType<BillingPartiesService['resolve']>>, kind: BillingKind) {
  if (kind !== 'INVOICE' && kind !== 'BILL_OF_SUPPLY') return;
  const row = record(line), tax = record(row.taxTreatment);
  if (!/^\d{4,8}$/.test(string(row.sacHsn))) bad('verified HSN or SAC');
  if (tax.supplyKind !== 'DOMESTIC' || !tax.versionId || tax.placeState !== parties.place ||
      tax.supplierGstin !== parties.organization.gstin) bad('verified domestic tax provenance for this registration');
  if (kind === 'INVOICE' && tax.classification !== 'TAXABLE') bad('taxable invoice line');
  if (kind === 'BILL_OF_SUPPLY' && !['NIL_RATED', 'EXEMPT'].includes(string(tax.classification))) bad('exempt or nil-rated supply');
}
