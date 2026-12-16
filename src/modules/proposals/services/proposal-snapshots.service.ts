import { Injectable } from '@nestjs/common';
import type { Prisma, Proposal, ProposalRevision } from '../../../generated/prisma/client';
import { documentProjection } from '../../commercial-documents/utils/document-projection.util';
import { day } from '../../quotations/utils/quotation-input.util';
import { QuotationSourcesService } from '../../quotations/services/quotation-sources.service';
import { type Actor, type Tx } from '../../settings/services/settings-store.service';
import { ProposalAccessService } from './proposal-access.service';

@Injectable()
export class ProposalSnapshotsService {
  constructor(private readonly access: ProposalAccessService, private readonly sources: QuotationSourcesService) {}

  async capture(tx: Tx, actor: Actor, owner: Proposal, row: ProposalRevision) {
    const { client, revision } = await this.access.source(tx, actor, owner);
    await this.access.employee(tx, owner.departmentId, row.preparedById);
    const [organization, recipients, attachments] = await Promise.all([
      tx.organizationProfile.findUnique({ where: { id: 1 }, select: { displayName: true, legalName: true, gstin: true,
        addresses: { select: { line1: true, line2: true, city: true, region: true, postalCode: true, country: true } } } }),
      this.sources.contacts(tx, client.id, row.contactId, null),
      tx.commercialAttachment.findMany({ where: { proposalRevisionId: row.id, media: { scanStatus: 'CLEAN',
        status: 'ACTIVE', deletedAt: null } }, select: { id: true, media: { select: { originalName: true, checksumSha256: true } } } }),
    ]);
    const quotation = revision?.issuedSnapshot ? documentProjection(revision.issuedSnapshot, 'QUOTATION') : null;
    return { schemaVersion: 1, subject: row.subject, proposalDate: day(row.proposalDate), validUntil: day(row.validUntil),
      organization, recipients: { contact: recipients.contact && { name: recipients.contact.name, designation: recipients.contact.designation,
        email: recipients.contact.email, phone: recipients.contact.phone } }, sections: row.content as Prisma.InputJsonValue,
      client: { displayName: client.displayName, legalName: client.legalName, gstin: client.gstin, email: client.email, phone: client.phone },
      ...(quotation ? { quotationReference: { number: quotation.number, revisionLabel: quotation.revision,
        currency: quotation.currency, grandTotal: quotation.totals.grandTotal } } : {}), attachments };
  }
}
