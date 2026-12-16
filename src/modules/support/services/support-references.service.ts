import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { BillingAccessService } from '../../billing/services/billing-access.service';
import { CatalogAccessService } from '../../catalog/services/catalog-access.service';
import { DealAccessService } from '../../deals/services/deal-access.service';
import { LeadReadsService } from '../../leads/services/lead-reads.service';
import { PaymentAccessService } from '../../payments/services/payment-access.service';
import { ProjectAccessService } from '../../projects/services/project-access.service';
import { QuotationAccessService } from '../../quotations/services/quotation-access.service';
import { quotationPermissions } from '../../quotations/constants/quotation-permissions.constants';
import { choice, idText, object, optionalBool } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { TrainingAccessService } from '../../training/services/training-access.service';
import { SupportAccessService } from './support-access.service';
import { supportPermissions as p } from '../constants/support-permissions.constants';
import { supportLock } from './support-tickets.service';

const columns = {
  LEAD: 'leadId', DEAL: 'dealId', QUOTATION_REVISION: 'quotationRevisionId', PROJECT: 'projectId',
  OFFERING: 'offeringId', ENROLLMENT: 'enrollmentId', AGREEMENT: 'agreementId', INVOICE: 'invoiceId', PAYMENT: 'paymentId',
} as const;
type Kind = keyof typeof columns;
const kinds = Object.keys(columns) as Kind[];
const unavailable = () => new NotFoundException('Related record is unavailable.');

@Injectable()
export class SupportReferencesService {
  constructor(private readonly db: PrismaService, private readonly support: SupportAccessService, private readonly grants: CatalogAccessService,
    private readonly deals: DealAccessService, private readonly leads: LeadReadsService, private readonly quotes: QuotationAccessService,
    private readonly projects: ProjectAccessService, private readonly training: TrainingAccessService, private readonly billing: BillingAccessService,
    private readonly payments: PaymentAccessService) {}

  private async label(tx: Tx, actor: Actor, kind: Kind, id: string, clientId: string | null) {
    const match = (actual: string) => {
      if (actual !== clientId) throw unavailable();
    };
    switch (kind) {
      case 'LEAD': {
        const where = await this.leads.buildLeadVisibilityWhere(actor.sub, actor.userType, 'leads.view', tx);
        const row = await tx.lead.findFirst({ where: { id, ...where }, select: { leadCode: true, leadName: true } });
        if (!row || (clientId && !await tx.deal.count({ where: { sourceLeadId: id, clientId, deletedAt: null } }))) {
          throw unavailable();
        }
        if (!clientId && await tx.deal.count({ where: { sourceLeadId: id, deletedAt: null } })) throw unavailable();
        return row.leadCode + ' · ' + row.leadName;
      }
      case 'DEAL': {
        const row = await this.deals.row(tx, actor, id);
        match(row.clientId);
        return 'Deal ' + row.code;
      }
      case 'QUOTATION_REVISION': {
        const row = await tx.quotationRevision.findUnique({ where: { id },
          select: { quotationId: true, revision: true, current: true } });
        if (!row) throw unavailable();
        const quote = await this.quotes.row(tx, actor, row.quotationId);
        match(quote.clientId);
        if (!row.current) await this.quotes.require(tx, actor, quotationPermissions.history, quote);
        return 'Quotation revision ' + row.revision;
      }
      case 'PROJECT': {
        const row = await this.projects.row(tx, actor, id);
        match(row.clientId);
        return row.name;
      }
      case 'OFFERING': {
        const grant = await this.grants.resolve(tx, actor, 'catalog.view');
        const row = await tx.serviceOffering.findFirst({ where: { id, deletedAt: null, ...this.grants.offeringWhere(grant) },
          select: { title: true, type: true } });
        if (!row) throw unavailable();
        return row.title;
      }
      case 'ENROLLMENT': {
        const batch = await this.training.where(tx, actor);
        const row = await tx.trainingEnrollment.findFirst({ where: { id, clientId: clientId ?? '__none__',
          placements: { some: { batch } } }, select: { placements: {
            where: { batch }, orderBy: { createdAt: 'desc' }, take: 1, select: { batch: { select: { code: true, kind: true } } },
          } } });
        if (!row) throw unavailable();
        const placement = row.placements[0]?.batch;
        return placement ? placement.kind + ' enrollment · ' + placement.code : 'Enrollment';
      }
      case 'AGREEMENT': {
        const row = await tx.billingAgreement.findFirst({ where: { id, clientId: clientId ?? '__none__',
          AND: [await this.billing.agreementFilter(tx, actor)] }, select: { id: true } });
        if (!row) throw unavailable();
        return 'Commercial agreement';
      }
      case 'INVOICE': {
        const row = await tx.billingInvoice.findFirst({ where: { id, clientId: clientId ?? '__none__',
          AND: [await this.billing.invoiceFilter(tx, actor)] }, select: { number: true } });
        if (!row) throw unavailable();
        return row.number ?? 'Billing document';
      }
      case 'PAYMENT': {
        const row = await tx.paymentRecord.findFirst({ where: { id, clientId: clientId ?? '__none__',
          AND: [await this.payments.paymentFilter(tx, actor)] }, select: { id: true } });
        if (!row) throw unavailable();
        return 'Payment reference';
      }
    }
  }

  add(actor: Actor, ticketId: string, input: unknown) {
    const body = object(input, ['kind', 'id', 'primary']);
    const kind = choice(body.kind, kinds, 'reference kind');
    const id = idText(body.id);
    const primary = optionalBool(body.primary);
    return this.db.$transaction(async tx => {
      const ticket = await this.support.ticket(tx, actor, ticketId, p.create, true);
      const label = await this.label(tx, actor, kind, id, ticket.clientId);
      const reference: Prisma.SupportReferenceUncheckedCreateInput = { ticketId, [columns[kind]]: id };
      if (await tx.supportReference.count({ where: { ticketId, OR: [{ [columns[kind]]: id },
        ...(primary ? [{ primarySlot: 1 }] : [])] } })) {
        throw new ConflictException('This context is already linked or the ticket already has a primary reference.');
      }
      const row = await tx.supportReference.create({ data: { ...reference, ticketId, primarySlot: primary ? 1 : null } });
      await tx.auditLog.create({ data: { module: 'support', entityType: 'SUPPORT_REFERENCE', entityId: row.id,
        action: 'CREATE', actorUserId: actor.sub, newValues: { ticketId, kind, primary } } });
      return { id: row.id, referenceId: id, kind, label, primary };
    }, supportLock);
  }

  list(actor: Actor, ticketId: string) {
    return this.db.$transaction(async tx => {
      const ticket = await this.support.ticket(tx, actor, ticketId);
      const rows = await tx.supportReference.findMany({ where: { ticketId }, orderBy: { primarySlot: 'desc' }, take: 100 });
      const visible = await Promise.all(rows.map(async row => {
        const kind = kinds.find(key => row[columns[key]]);
        const id = kind && row[columns[kind]];
        if (!kind || !id) return null;
        try { return { id: row.id, referenceId: id, kind, label: await this.label(tx, actor, kind, id, ticket.clientId),
          primary: row.primarySlot === 1 }; }
        catch (error) {
          if (error instanceof ForbiddenException || error instanceof NotFoundException) return null;
          throw error;
        }
      }));
      return visible.filter(row => row !== null);
    });
  }
}
