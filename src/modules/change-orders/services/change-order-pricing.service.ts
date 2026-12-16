import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma, Project } from '../../../generated/prisma/client';
import { ClientAccessService } from '../../clients/services/client-access.service';
import { list, record } from '../../commercial-documents/utils/document-projection.util';
import { D, paymentAmounts, quotationTotals, readDiscount } from '../../quotations/utils/quotation-calculation.util';
import { currencyCode, day, optionalId, readAdvance, readFinal, textTerms } from '../../quotations/utils/quotation-input.util';
import { QuotationItemsService } from '../../quotations/services/quotation-items.service';
import { QuotationSourcesService } from '../../quotations/services/quotation-sources.service';
import { QuotationTaxService, readSupply } from '../../quotations/services/quotation-tax.service';
import { previewDay } from '../../settings/documents/services/document-numbering.service';
import { bad, dateOnly, nullableText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { executionPermissions as p } from '../../projects/constants/execution-permissions.constants';
import { ProjectAccessService } from '../../projects/services/project-access.service';
import { hours } from '../../projects/utils/project-input.util';

export const changeFields = ['subject', 'validUntil', 'currency', 'contactId', 'addressId', 'items', 'overallDiscount',
  'advance', 'finalPayment', 'supplyKind', 'placeState', 'eligibilityReference', 'customerReference', 'notes', 'terms', 'exclusions',
  'internalNotes', 'requirements', 'scope', 'estimatedHours', 'scheduleImpact', 'milestones', 'deliverables'] as const;

const captureJson = (value: unknown): Prisma.InputJsonObject => JSON.parse(JSON.stringify(value));
const requiredList = (value: unknown, field: string) => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 40) bad(field);
  return value.map(item => requiredText(item, field, 220));
};

@Injectable()
export class ChangeOrderPricingService {
  constructor(private readonly items: QuotationItemsService, private readonly sources: QuotationSourcesService,
    private readonly clients: ClientAccessService, private readonly projects: ProjectAccessService) {}

  async prepare(tx: Tx, actor: Actor, project: Project, input: unknown, editors: string[]) {
    const body = object(input, changeFields);
    const subject = requiredText(body.subject, 'Change Order subject', 180);
    const date = dateOnly(previewDay(undefined), 'document date');
    const validUntil = dateOnly(body.validUntil, 'valid through');
    if (validUntil < date) bad('future document validity');
    const currency = currencyCode(body.currency ?? project.currency);
    if (currency !== project.currency) bad('currency matching the Project');
    const organization = await tx.organizationProfile.findUnique({ where: { id: 1 },
      select: { displayName: true, legalName: true, gstin: true, supplierState: true,
        addresses: { select: { kind: true, line1: true, line2: true, city: true, region: true, postalCode: true, country: true } } } });
    const client = await this.clients.parent(tx, actor, project.clientId);
    if (client.status !== 'ACTIVE') bad('active Project client');
    const recipients = await this.sources.contacts(tx, client.id, optionalId(body.contactId), optionalId(body.addressId));
    const supply = readSupply(body);
    const tax = new QuotationTaxService(tx, { ...supply, currency, date, organization });
    const owner = { departmentId: project.departmentId, createdById: project.createdById, assignedToId: project.managerId };
    const lines = await this.items.normalize(tx, actor, owner, body.items ?? [], currency, tax, [], null, async () => {
      await this.projects.row(tx, actor, project.id, p.changeEdit);
    });
    if (lines.some(line => line.line.optional || line.sourceSnapshot && line.sourceSnapshot.businessType !== 'DEVELOPMENT'))
      bad('required Development items');
    const overallDiscount = readDiscount(body.overallDiscount), totals = quotationTotals(lines.map(line => line.line), overallDiscount);
    const advance = body.advance === undefined ? { mode: 'NONE' as const, value: null } : readAdvance(body.advance);
    const finalPayment = body.finalPayment === undefined ? { kind: 'COMPLETION' as const, date: null, termsId: null } :
      readFinal(body.finalPayment, date);
    const configuredTerms = finalPayment.termsId ? await tx.paymentTerms.findFirst({ where: { id: finalPayment.termsId, status: 'ACTIVE' },
      select: { name: true, description: true, dueDays: true } }) : null;
    if (finalPayment.termsId && !configuredTerms) bad('active payment terms');
    const { internalNotes, ...publicTerms } = textTerms(body);
    const requirements = requiredText(body.requirements, 'additional requirements', 12000);
    const scope = requiredText(body.scope, 'additional scope', 12000);
    const scheduleImpact = nullableText(body.scheduleImpact, 'schedule impact', 4000) ?? null;
    const milestones = requiredList(body.milestones, 'additional milestone');
    const deliverables = requiredList(body.deliverables, 'additional deliverable');
    const estimatedHours = hours(body.estimatedHours)?.toFixed(2) ?? null;
    const sections = [{ type: 'heading', text: 'Additional requirements' }, { type: 'paragraph', text: requirements },
      { type: 'heading', text: 'Additional scope' }, { type: 'paragraph', text: scope },
      ...(estimatedHours ? [{ type: 'paragraph', text: 'Estimated additional hours: ' + estimatedHours }] : []),
      ...(scheduleImpact ? [{ type: 'paragraph', text: scheduleImpact }] : []),
      ...(milestones.length ? [{ type: 'heading', text: 'Additional milestones' }, { type: 'list', values: milestones }] : []),
      ...(deliverables.length ? [{ type: 'heading', text: 'Additional deliverables' }, { type: 'list', values: deliverables }] : [])];
    const content = { schemaVersion: 1, subject, currency, quotationDate: day(date), validUntil: day(validUntil), organization,
      client: { id: client.id, displayName: client.displayName, legalName: client.legalName, gstin: client.gstin,
        email: client.email, phone: client.phone }, recipients,
      items: lines.map(line => ({ item: line.input, tax: line.tax, catalog: line.sourceSnapshot })),
      totals: { ...totals, payment: paymentAmounts(totals.selected.grandTotal, advance) },
      terms: { ...publicTerms, ...supply, overallDiscount, advance, finalPayment, configuredTerms },
      sections, additionalScope: { requirements, scope, estimatedHours, scheduleImpact, milestones, deliverables },
      projectReference: { id: project.id, number: project.number, provenance: project.source,
        acceptanceId: project.acceptanceId, dealId: project.dealId } };
    return { subject, validUntil, draft: captureJson({ input: body, content, editors: [...new Set([...editors, actor.sub])], internalNotes }) };
  }

  assertCommercial(value: unknown) {
    const content = record(record(value).content), selected = record(record(content.totals).selected);
    if (!list(content.items).length || !D(String(selected.grandTotal ?? '0')).gt(0))
      throw new ConflictException('Issuance requires an additive Change Order with a positive total.');
    return { content, selected };
  }
}
