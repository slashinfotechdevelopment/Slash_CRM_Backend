import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { Quotation, Prisma, QuotationRevision } from '../../../generated/prisma/client';
import { previewDay } from '../../settings/documents/services/document-numbering.service';
import type { Tx } from '../../settings/services/settings-store.service';
import { type Actor, QuotationAccessService } from './quotation-access.service';
import { termsOf } from './quotation-draft.service';
import { day } from '../utils/quotation-input.util';
import { storedInput } from './quotation-items.service';
import { QuotationSourcesService } from './quotation-sources.service';
import { type withLines } from './quotation-drafts.service';

type Revision = Prisma.QuotationRevisionGetPayload<{ include: typeof withLines }>;

export function effectiveQuotationStatus(revision: Pick<QuotationRevision, 'status' | 'validUntil'>, today: string = previewDay(undefined)) {
  return revision.status === 'ISSUED' && day(revision.validUntil) < today ? 'EXPIRED' : revision.status;
}

export function openValidity(revision: QuotationRevision, now = new Date()) {
  if (day(revision.validUntil) < previewDay(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now)))
    throw new ConflictException('This quotation validity period has expired.');
}

@Injectable()
export class QuotationSnapshotService {
  constructor(private readonly sources: QuotationSourcesService, private readonly access: QuotationAccessService) {}

  async capture(tx: Tx, actor: Actor, quote: Quotation, row: Revision) {
    const client = await this.sources.check(tx, actor, quote);
    await this.access.employee(tx, quote.departmentId, row.preparedById);
    const recipients = await this.sources.contacts(tx, quote.clientId, row.contactId, row.addressId);
    const terms = termsOf(row);
    const [organization, configuredTerms, preparedBy] = await Promise.all([
      tx.organizationProfile.findUnique({ where: { id: 1 },
        select: { displayName: true, legalName: true, gstin: true, supplierState: true,
          addresses: { select: { kind: true, line1: true, line2: true, city: true, region: true, postalCode: true, country: true } } } }),
      terms.finalPayment.termsId ? tx.paymentTerms.findFirst({ where: { id: terms.finalPayment.termsId, status: 'ACTIVE' },
        select: { id: true, code: true, name: true, description: true, dueDays: true } }) : null,
      tx.user.findUniqueOrThrow({ where: { id: row.preparedById }, select: { id: true, name: true, userCode: true } }),
    ]);
    if (terms.finalPayment.termsId && !configuredTerms) throw new ConflictException('The configured payment term is no longer active.');
    const versions = [...new Set(row.items.map(item => item.taxVersionId).filter((item): item is string => item !== null))];
    if (versions.length && await tx.organizationTaxVersion.count({ where: { id: { in: versions },
      status: { in: ['PUBLISHED', 'RETIRED'] }, effectiveFrom: { lte: row.quotationDate },
      OR: [{ effectiveTo: null }, { effectiveTo: { gt: row.quotationDate } }] } }) !== versions.length)
      throw new ConflictException('Refresh the draft?s tax versions before issuing.');
    for (const item of row.items) {
      if (!item.taxVersionId) continue;
      const tax = item.taxSnapshot as { supplierState?: string | null; supplierGstin?: string | null };
      if (tax.supplierState !== organization?.supplierState || tax.supplierGstin !== organization?.gstin)
        throw new ConflictException('The supplier tax identity changed. Refresh the draft before issuing.');
    }
    const draftTaxes = row.items.some(item => storedInput(item).taxMode !== 'NONE');
    if (draftTaxes && (!organization?.gstin || !organization.supplierState))
      throw new BadRequestException('The supplier GST configuration is incomplete.');
    return {
      schemaVersion: 1, draftReference: quote.draftReference, subject: row.subject, revision: row.revision,
      quotationDate: day(row.quotationDate), validUntil: day(row.validUntil), currency: row.currency,
      organization, client: { id: client.id, code: client.code, type: client.type, displayName: client.displayName,
        legalName: client.legalName, gstin: client.gstin, email: client.email, phone: client.phone },
      recipients, preparedBy, terms: { ...terms, configuredTerms }, totals: row.totals as Prisma.InputJsonValue,
      items: row.items.map(item => ({ item: storedInput(item), tax: item.taxSnapshot as Prisma.InputJsonValue,
        catalog: item.sourceSnapshot as Prisma.InputJsonValue | null })),
    };
  }
}
