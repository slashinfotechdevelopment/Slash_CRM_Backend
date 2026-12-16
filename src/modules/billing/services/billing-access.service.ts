import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { CatalogAccessService } from '../../catalog/services/catalog-access.service';
import { ClientAccessService } from '../../clients/services/client-access.service';
import { record } from '../../commercial-documents/utils/document-projection.util';
import { digest } from '../utils/billing-values.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';

export const p = {
  view: 'billing.view', create: 'billing.create', edit: 'billing.edit', approve: 'billing.approve',
  issue: 'billing.issue', cancel: 'billing.cancel', adjust: 'billing.adjust', schedule: 'billing.schedules',
  work: 'billing.approve_hours', report: 'billing.reports', export: 'billing.export', share: 'billing.share',
  rules: 'billing.approval_rules', download: 'billing.download',
} as const;

export async function billingLock(tx: Tx) {
  const rows = await tx.$queryRaw<unknown[]>`SELECT id FROM billing_mutex WHERE id = 1 FOR UPDATE`;
  if (rows.length !== 1) throw new ConflictException('Billing coordination is unavailable.');
}

export function billingAudit(tx: Tx, actor: Actor, entityType: string, entityId: string, event: string,
  data: Prisma.InputJsonObject = {}) {
  return tx.auditLog.create({ data: {
    module: 'billing', actorUserId: actor.sub, entityType, entityId, action: 'UPDATE', newValues: { event, ...data },
  } });
}

@Injectable()
export class BillingAccessService {
  constructor(private readonly grants: CatalogAccessService, private readonly clients: ClientAccessService) {}

  async owner(tx: Tx, actor: Actor, permission: string): Promise<Prisma.BillingInvoiceWhereInput> {
    const grant = await this.grants.resolve(tx, actor, permission, 'execution');
    if (grant.scopes.includes('ALL')) return {};
    const OR: Prisma.BillingInvoiceWhereInput[] = [];
    if (grant.scopes.includes('OWN')) OR.push({ creatorId: actor.sub });
    const client = this.clients.where({ ...grant, scopes: grant.scopes.filter(scope => scope !== 'OWN') });
    OR.push({ client });
    return { OR };
  }

  async clientScope(tx: Tx, actor: Actor) {
    return this.clients.where(await this.clients.grant(tx, actor, 'clients.view'));
  }

  async invoiceFilter(tx: Tx, actor: Actor, permission = p.view as string): Promise<Prisma.BillingInvoiceWhereInput> {
    return { AND: [
      { client: await this.clientScope(tx, actor) },
      ...await Promise.all([...new Set([p.view, permission])].map(code => this.owner(tx, actor, code))),
    ] };
  }

  async agreementFilter(tx: Tx, actor: Actor, permission = p.view as string): Promise<Prisma.BillingAgreementWhereInput> {
    const filter = await this.invoiceFilter(tx, actor, permission);
    return filter as Prisma.BillingAgreementWhereInput;
  }

  async destination(tx: Tx, actor: Actor, clientId: string, permission: string) {
    const grant = await this.grants.resolve(tx, actor, permission, 'execution');
    const client = await this.clients.parent(tx, actor, clientId);
    if (client.status !== 'ACTIVE') throw new ConflictException('Choose an active billing Client.');
    if (grant.scopes.includes('ALL') || grant.scopes.includes('OWN')) return client;
    if (await tx.client.count({ where: { id: clientId, ...this.clients.where(grant) } })) return client;
    throw new ForbiddenException('This Client is outside your billing scope.');
  }

  async invoice(tx: Tx, actor: Actor, id: string, permission = p.view as string) {
    const row = await tx.billingInvoice.findFirst({ where: { id, ...await this.invoiceFilter(tx, actor, permission) },
      include: { claims: { orderBy: { id: 'asc' } }, reviews: { orderBy: { createdAt: 'asc' } } } });
    if (!row) throw new NotFoundException('Billing document is unavailable.');
    return row;
  }

  async agreement(tx: Tx, actor: Actor, id: string, permission = p.view as string) {
    const row = await tx.billingAgreement.findFirst({ where: { id, ...await this.agreementFilter(tx, actor, permission) },
      include: { lines: { orderBy: { lineKey: 'asc' } } } });
    if (!row) throw new NotFoundException('Billable agreement is unavailable.');
    const snapshot = record(row.snapshot);
    const linesHash = digest({ items: [...row.lines].sort((a, b) => a.lineKey.localeCompare(b.lineKey)).map(line => line.snapshot) });
    if (digest(snapshot) !== row.sourceHash || snapshot.linesHash !== linesHash)
      throw new ConflictException('The agreement and its lines require integrity reconciliation.');
    return row;
  }
}
