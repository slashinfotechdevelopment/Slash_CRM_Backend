import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { Deal, Prisma } from '../../../generated/prisma/client';
import { type CatalogActor } from '../../catalog/services/catalog-access.service';
import { CatalogCodeService } from '../../catalog/services/catalog-code.service';
import { CatalogPersistenceService } from '../../catalog/services/catalog-persistence.service';
import { ClientAccessService, type Tx } from '../../clients/services/client-access.service';
import { DealAccessService } from './deal-access.service';
import { DealAuditService } from './deal-audit.service';
import { DealCommercialService } from './deal-commercial.service';
import type { AssignDealDto, CreateDealDto, DealDraftDto, DealPricingDto, DealTextDto, UpdateDealDto } from '../dto/deal.dto';
import { dealPermissions as p } from '../constants/deal-permissions.constants';

function textFields(input: Partial<DealTextDto>, before?: Deal) {
  const { expectedStart, expectedEnd, ...fields } = input;
  const asDate = (value?: string | null) => value ? new Date(value + 'T00:00:00.000Z') : value;
  const start = asDate(expectedStart);
  const end = asDate(expectedEnd);
  const effectiveStart = start === undefined ? before?.expectedStart : start;
  const effectiveEnd = end === undefined ? before?.expectedEnd : end;
  if (effectiveStart && effectiveEnd && effectiveEnd < effectiveStart)
    throw new BadRequestException('Expected end date must be on or after the start date.');
  return { ...fields, expectedStart: start, expectedEnd: end };
}

@Injectable()
export class DealService {
  constructor(private readonly db: CatalogPersistenceService, private readonly access: DealAccessService,
    private readonly clients: ClientAccessService, private readonly commercial: DealCommercialService,
    private readonly codes: CatalogCodeService, private readonly audit: DealAuditService) {}

  create(actor: CatalogActor, { clientId, ...draft }: CreateDealDto) {
    return this.db.write(tx => this.createInTransaction(tx, actor, clientId, draft), 'Deal');
  }

  async requireClient(tx: Tx, actor: CatalogActor, id: string) {
    const client = await this.clients.parent(tx, actor, id, undefined, 'current', true);
    if (client.status !== 'ACTIVE') throw new ConflictException('Choose an active client.');
    return client;
  }

  async createInTransaction(tx: Tx, actor: CatalogActor, clientId: string, dto: DealDraftDto, sourceLeadId?: string) {
    const { departmentId, assignedToId, pricing: _pricing, serviceCategoryId: _category,
      serviceOfferingId: _offering, offeringPlanId: _plan, ...text } = dto;
    const ownership = { departmentId, assignedToId };
    await this.requireClient(tx, actor, clientId);
    const terms = await this.draftTerms(tx, actor, dto);
    const deal = await tx.deal.create({ data: {
      ...textFields(text), title: text.title, ...ownership, ...terms,
      clientId, sourceLeadId, code: await this.codes.nextCode(tx, 'DL'), createdById: actor.sub,
    } });
    await this.audit.record(tx, actor, deal.id, 'CREATE', 'Deal created', undefined, deal);
    return deal;
  }

  preview(actor: CatalogActor, dto: DealDraftDto) {
    return this.db.read(tx => this.draftTerms(tx, actor, dto));
  }

  private async draftTerms(tx: Tx, actor: CatalogActor, dto: DealDraftDto) {
    const codes = [p.view, p.create, ...(dto.assignedToId ? [p.assign] : []),
      ...(dto.pricing && Object.values(dto.pricing).some(value => value !== undefined) ? [p.pricing] : [])];
    for (const code of codes) this.access.destination(await this.access.grant(tx, actor, code), dto, actor.sub);
    await this.access.eligibleOwner(tx, dto);
    const { offering, plan } = await this.commercial.selection(tx, actor, dto);
    return this.commercial.terms(offering, plan, dto.pricing);
  }

  private draft(row: Deal) {
    if (row.status !== 'DRAFT') throw new ConflictException('Only draft deals can be edited or repriced.');
  }

  private async save(tx: Tx, actor: CatalogActor, before: Deal, data: Prisma.DealUncheckedUpdateInput,
    action: 'UPDATE' | 'STATUS_CHANGE' | 'DELETE' | 'RESTORE', event: string) {
    const after = await tx.deal.update({ where: { id: before.id }, data: { ...data, updatedById: actor.sub } });
    await this.audit.record(tx, actor, before.id, action, event, before, after);
    return after;
  }

  update(actor: CatalogActor, id: string, dto: UpdateDealDto) {
    return this.db.write(async tx => {
      const row = await this.access.row(tx, actor, id, p.update, false, true);
      this.draft(row);
      return this.save(tx, actor, row, textFields(dto, row), 'UPDATE', 'Draft details updated');
    }, 'Deal');
  }

  reprice(actor: CatalogActor, id: string, pricing: DealPricingDto) {
    return this.db.write(async tx => {
      const row = await this.access.row(tx, actor, id, p.pricing, false, true);
      this.draft(row);
      const { offering, plan } = await this.commercial.selection(tx, actor, row);
      return this.save(tx, actor, row, this.commercial.terms(offering, plan, pricing), 'UPDATE', 'Draft repriced');
    }, 'Deal');
  }

  assign(actor: CatalogActor, id: string, dto: AssignDealDto) {
    return this.db.write(async tx => {
      const row = await this.access.row(tx, actor, id, p.assign, false, true);
      if (row.status === 'COMPLETED' || row.status === 'CANCELLED')
        throw new ConflictException('Terminal deals retain their final ownership.');
      for (const permission of [p.assign, p.view])
        this.access.destination(await this.access.grant(tx, actor, permission), dto, row.createdById);
      await this.access.eligibleOwner(tx, dto);
      return this.save(tx, actor, row, dto, 'UPDATE', 'Deal ownership changed');
    }, 'Deal');
  }

  transition(actor: CatalogActor, id: string, status: 'CONFIRMED' | 'COMPLETED' | 'CANCELLED', reason?: string) {
    return this.db.write(async tx => {
      const row = await this.access.row(tx, actor, id, status === 'CONFIRMED' ? p.approve : p.status, false, true);
      const now = new Date();
      let data: Prisma.DealUncheckedUpdateInput;
      if (status === 'CONFIRMED' && row.status === 'DRAFT') {
        await this.requireClient(tx, actor, row.clientId);
        await this.access.eligibleOwner(tx, row);
        await this.commercial.selection(tx, actor, row);
        data = { confirmedAt: now, confirmedById: actor.sub, confirmationSnapshot: this.commercial.confirmation(row) };
      } else if (status === 'COMPLETED' && row.status === 'CONFIRMED') {
        data = { completedAt: now, completedById: actor.sub };
      } else if (status === 'CANCELLED' && (row.status === 'DRAFT' || row.status === 'CONFIRMED')) {
        if (!reason?.trim()) throw new BadRequestException('Cancellation reason is required.');
        data = { cancelledAt: now, cancelledById: actor.sub, cancellationReason: reason };
      } else {
        throw new ConflictException('The requested Deal transition is unavailable.');
      }
      return this.save(tx, actor, row, { ...data, status }, 'STATUS_CHANGE', 'Deal ' + status.toLowerCase());
    }, 'Deal');
  }

  archive(actor: CatalogActor, id: string, restore: boolean) {
    return this.db.write(async tx => {
      const row = await this.access.row(tx, actor, id, restore ? p.restore : p.archive, restore, true);
      if (row.status !== 'COMPLETED' && row.status !== 'CANCELLED')
        throw new ConflictException('Only completed or cancelled deals can be archived or restored.');
      const data = restore ? { deletedAt: null, deletedById: null, restoredAt: new Date(), restoredById: actor.sub }
        : { deletedAt: new Date(), deletedById: actor.sub };
      return this.save(tx, actor, row, data, restore ? 'RESTORE' : 'DELETE', restore ? 'Deal restored' : 'Deal archived');
    }, 'Deal');
  }
}
