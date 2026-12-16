import { ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { BillingAccessService, p as bp } from '../../billing/services/billing-access.service';
import { CatalogAccessService } from '../../catalog/services/catalog-access.service';
import { ClientAccessService } from '../../clients/services/client-access.service';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { TrainingAccessService } from '../../training/services/training-access.service';
import { hasChequeHold } from '../repositories/payment-cheque-hold.repository';
import { pp } from '../repositories/payment-audit.repository';

export async function paymentLock(tx: Tx) {
  const rows = await tx.$queryRaw<unknown[]>`SELECT id FROM payment_mutex WHERE id = 1 FOR UPDATE`;
  if (rows.length !== 1) throw new ConflictException('Payment coordination is unavailable.');
}

@Injectable()
export class PaymentAccessService {
  constructor(
    private readonly grants: CatalogAccessService,
    private readonly clients: ClientAccessService,
    @Optional() private readonly billing?: BillingAccessService,
    @Optional() private readonly training?: TrainingAccessService,
  ) {}

  private billingSvc() {
    return this.billing ?? new BillingAccessService(this.grants, this.clients);
  }

  private trainingSvc() {
    return this.training ?? new TrainingAccessService(this.grants);
  }

  async requireGlobal(tx: Tx, actor: Actor, permission: string) {
    return this.grants.resolve(tx, actor, permission, 'execution');
  }

  async owner(tx: Tx, actor: Actor, permission: string): Promise<Prisma.PaymentRecordWhereInput> {
    const grant = await this.grants.resolve(tx, actor, permission, 'execution');
    if (grant.scopes.includes('ALL')) return {};
    const OR: Prisma.PaymentRecordWhereInput[] = [];
    if (grant.scopes.includes('OWN')) OR.push({ creatorId: actor.sub });
    const rest = grant.scopes.filter(s => s !== 'OWN');
    if (rest.length) OR.push({ client: this.clients.where({ ...grant, scopes: rest }) });
    return OR.length ? { OR } : { id: '__none__' };
  }

  async clientScope(tx: Tx, actor: Actor) {
    return this.clients.where(await this.clients.grant(tx, actor, 'clients.view'));
  }

  async clientWhereForPermission(tx: Tx, actor: Actor, permission: string): Promise<Prisma.ClientWhereInput> {
    const [viewPart, grant] = await Promise.all([
      this.clientScope(tx, actor),
      this.grants.resolve(tx, actor, permission, 'execution'),
    ]);
    if (grant.scopes.includes('ALL')) return viewPart;
    return { AND: [viewPart, this.clients.where(grant)] };
  }

  async paymentFilter(tx: Tx, actor: Actor, permission: string = pp.view): Promise<Prisma.PaymentRecordWhereInput> {
    const perms = [...new Set([pp.view, permission])];
    return {
      AND: [
        { client: await this.clientScope(tx, actor) },
        ...await Promise.all(perms.map(code => this.owner(tx, actor, code))),
      ],
    };
  }

  async payment(tx: Tx, actor: Actor, rawId: string, permission: string = pp.view) {
    const id = idText(rawId);
    const row = await tx.paymentRecord.findFirst({
      where: { id, ...await this.paymentFilter(tx, actor, permission) },
      include: {
        client: { select: { id: true, displayName: true, legalName: true, gstin: true } },
        paymentMethod: { select: { id: true, code: true, name: true, status: true } },
        bankAccount: { select: { id: true, bank: true, branch: true, accountLastFour: true, ifsc: true, status: true } },
        evidenceMedia: { select: { id: true, originalName: true, mimeType: true, fileSizeBytes: true, checksumSha256: true } },
        reviews: { orderBy: { createdAt: 'asc' }, include: { actor: { select: { id: true, name: true, email: true } } } },
        allocations: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: { invoice: { select: { id: true, number: true, kind: true, status: true, financial: true } } } },
        receipts: { orderBy: { createdAt: 'asc' }, select: { id: true, number: true, kind: true, issuedAt: true, snapshot: true, pdf: { select: { state: true, sha256: true } } } },
        refunds: { orderBy: { createdAt: 'asc' }, select: { id: true, amount: true, status: true, methodKind: true, transactionRef: true, createdAt: true, confirmedAt: true, effectiveDate: true, version: true } },
        reversals: { orderBy: { createdAt: 'asc' }, select: { id: true, kind: true, status: true, reason: true, creatorId: true, createdAt: true, confirmedAt: true, effectiveDate: true, version: true } },
        disputes: { orderBy: { openedAt: 'asc' } },
      },
    });
    if (!row) throw new NotFoundException('Payment record is unavailable.');
    if (row.allocations.length) {
      const where = await this.invoiceLookupWhere(tx, actor);
      const invoiceIds = [...new Set(row.allocations.map(event => event.invoiceId))];
      const visible = await tx.billingInvoice.findMany({ where: { AND: [where, { id: { in: invoiceIds } }] }, select: { id: true } });
      const visibleIds = new Set(visible.map(invoice => invoice.id));
      row.allocations = row.allocations.filter(event => visibleIds.has(event.invoiceId));
    }
    const evidenceMedia = row.evidenceMedia && {
      ...row.evidenceMedia, fileSizeBytes: Number(row.evidenceMedia.fileSizeBytes),
    };
    return { ...row, evidenceMedia, hasPendingChequeReversal: hasChequeHold(row) };
  }

  async destinationClient(tx: Tx, actor: Actor, clientId: string, permission: string) {
    const grant = await this.grants.resolve(tx, actor, permission, 'execution');
    const client = await this.clients.parent(tx, actor, clientId);
    if (client.status !== 'ACTIVE') throw new ConflictException('Choose an active Client.');
    if (grant.scopes.includes('ALL') || (permission === pp.record && grant.scopes.includes('OWN'))) return client;
    if (await tx.client.count({ where: { id: clientId, ...this.clients.where(grant) } })) return client;
    throw new ForbiddenException('This Client is outside your payment scope.');
  }

  async invoiceWhere(tx: Tx, actor: Actor, permission: string): Promise<Prisma.BillingInvoiceWhereInput> {
    const [billingPart, clientPart, grant] = await Promise.all([
      this.billingSvc().invoiceFilter(tx, actor, bp.view),
      this.clientScope(tx, actor),
      this.grants.resolve(tx, actor, permission, 'execution'),
    ]);
    if (grant.scopes.includes('ALL')) return { AND: [billingPart, { client: clientPart }] };
    const ownOrClient: Prisma.BillingInvoiceWhereInput[] = [];
    if (grant.scopes.includes('OWN')) ownOrClient.push({ creatorId: actor.sub });
    ownOrClient.push({ client: this.clients.where(grant) });
    return { AND: [billingPart, { client: clientPart }, { OR: ownOrClient }] };
  }

  async agreementWhere(tx: Tx, actor: Actor, permission: string): Promise<Prisma.BillingAgreementWhereInput> {
    const [billingPart, clientPart, grant] = await Promise.all([
      this.billingSvc().agreementFilter(tx, actor, bp.view),
      this.clientScope(tx, actor),
      this.grants.resolve(tx, actor, permission, 'execution'),
    ]);
    if (grant.scopes.includes('ALL')) return { AND: [billingPart, { client: clientPart }] };
    const ownOrClient: Prisma.BillingAgreementWhereInput[] = [];
    if (grant.scopes.includes('OWN')) ownOrClient.push({ creatorId: actor.sub });
    ownOrClient.push({ client: this.clients.where(grant) });
    return { AND: [billingPart, { client: clientPart }, { OR: ownOrClient }] };
  }

  async invoiceLookupWhere(tx: Tx, actor: Actor, permission: string = pp.view): Promise<Prisma.BillingInvoiceWhereInput> {
    try { return await this.invoiceWhere(tx, actor, permission); }
    catch (error) { if (error instanceof ForbiddenException) return { OR: [] }; throw error; }
  }

  async agreementLookupWhere(tx: Tx, actor: Actor, permission: string = pp.view): Promise<Prisma.BillingAgreementWhereInput> {
    try { return await this.agreementWhere(tx, actor, permission); }
    catch (error) { if (error instanceof ForbiddenException) return { OR: [] }; throw error; }
  }

  async invoiceInScope(tx: Tx, actor: Actor, invoiceId: string, permission: string) {
    const where = await this.invoiceWhere(tx, actor, permission);
    const row = await tx.billingInvoice.findFirst({
      where: { id: idText(invoiceId), ...where },
      include: { client: { select: { id: true, displayName: true, gstin: true } } },
    });
    if (!row) throw new NotFoundException('Billing document is unavailable or outside your authorization scope.');
    return row;
  }

  async agreementInScope(tx: Tx, actor: Actor, agreementId: string, permission: string) {
    const where = await this.agreementWhere(tx, actor, permission);
    const row = await tx.billingAgreement.findFirst({ where: { id: idText(agreementId), ...where } });
    if (!row) throw new NotFoundException('Commercial agreement is unavailable or outside your authorization scope.');
    return row;
  }

  async stipendReconciliationScope(tx: Tx, actor: Actor): Promise<Prisma.StipendDisbursementWhereInput> {
    const batch = await this.stipendBatchFilter(tx, actor, pp.reconcile);
    return { stipend: { enrollment: { placements: { some: { activeSlot: 1, batch } } } } };
  }

  async stipendBatchFilter(tx: Tx, actor: Actor, permission: string = pp.disburseStipend): Promise<Prisma.TrainingBatchWhereInput> {
    const [trainingWhere, grant] = await Promise.all([
      this.trainingSvc().where(tx, actor),
      this.grants.resolve(tx, actor, permission, 'execution'),
    ]);
    if (grant.scopes.includes('ALL')) return trainingWhere;
    return { AND: [trainingWhere, this.trainingSvc().scoped(grant)] };
  }
}
