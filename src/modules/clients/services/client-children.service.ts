import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { ClientAddress, ClientAssignment, ClientContact } from '../../../generated/prisma/client';
import type { RecordStatus } from '../../../generated/prisma/enums';
import { catalogPage } from '../../catalog/services/catalog-persistence.service';
import type { CatalogPageDto } from '../../catalog/dto/catalog.dto';
import { ClientAccessService, type ClientActor, employeeFilter, type Tx, userLabel } from './client-access.service';
import type { AddressDto, AssignmentDto, ContactDto, UpdateAddressDto, UpdateAssignmentDto, UpdateContactDto } from '../dto/client.dto';
import { clientPermissions as p } from '../constants/client-permissions.constants';
import { ClientPersistenceService } from './client-persistence.service';
import { emailValue, pageArguments, phoneValue } from './client.service';

const permissions = { contacts: p.contacts, addresses: p.addresses, assignments: p.assign };
const entities = { contacts: 'CONTACT', addresses: 'ADDRESS', assignments: 'ASSIGNMENT' };
export type ChildKind = keyof typeof permissions;
type Child = ClientContact | ClientAddress | ClientAssignment;

@Injectable()
export class ClientChildrenService {
  constructor(private readonly db: ClientPersistenceService, private readonly access: ClientAccessService) {}

  list(actor: ClientActor, clientId: string, kind: ChildKind, query: CatalogPageDto, archived: boolean, archivedClient: boolean) {
    return this.db.read(async (tx) => {
      const parent = await this.access.parent(tx, actor, clientId, archived ? p.archived : p.view,
        archived ? 'any' : 'current');
      const where = { clientId, deletedAt: archived && !(parent.deletedAt && archivedClient)
        ? { not: null } : archived ? undefined : null };
      const args = { where, ...pageArguments(query), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] } as const;
      if (kind === 'contacts') return catalogPage(await tx.clientContact.findMany({ ...args, orderBy: [...args.orderBy] }),
        await tx.clientContact.count({ where }), query);
      if (kind === 'addresses') return catalogPage(await tx.clientAddress.findMany({ ...args, orderBy: [...args.orderBy] }),
        await tx.clientAddress.count({ where }), query);
      const assignments = await tx.clientAssignment.findMany({
        ...args, orderBy: [...args.orderBy], include: { employee: { select: userLabel } },
      });
      const eligible = await tx.user.findMany({
        where: { ...employeeFilter(parent.departmentId), id: { in: assignments.map((item) => item.employeeId) } },
        select: { id: true },
      });
      const ids = new Set(eligible.map(({ id }) => id));
      return catalogPage(assignments.map((item) => ({ ...item, eligible: ids.has(item.employeeId) })),
        await tx.clientAssignment.count({ where }), query);
    });
  }

  private async find(tx: Tx, clientId: string, id: string, kind: ChildKind, archived: boolean) {
    const where = { id, clientId, deletedAt: archived ? { not: null } : null };
    const child = kind === 'contacts' ? await tx.clientContact.findFirst({ where }) :
      kind === 'addresses' ? await tx.clientAddress.findFirst({ where }) : await tx.clientAssignment.findFirst({ where });
    if (!child) throw new NotFoundException('Client record not found.');
    return child;
  }

  private async save(tx: Tx, actor: ClientActor, clientId: string, kind: ChildKind,
    fields: UpdateContactDto | UpdateAddressDto | AssignmentDto | UpdateAssignmentDto, before?: Child) {
    const id = before?.id;
    const others = { clientId, deletedAt: null, id: { not: id } };
    const auditFields = { updatedById: actor.sub };
    const createFields = { ...auditFields, createdById: actor.sub, clientId };
    if (kind === 'contacts') {
      const dto = fields as UpdateContactDto;
      const data = { ...dto, phone: phoneValue(dto.phone), email: emailValue(dto.email), ...auditFields };
      if (data.isPrimary) {
        this.requireActive(before);
        const previous = await tx.clientContact.findFirst({ where: { ...others, isPrimary: true } });
        if (previous) {
          const row = await tx.clientContact.update({
            where: { id: previous.id }, data: { isPrimary: false, ...auditFields },
          });
          await this.db.record(tx, actor, clientId, 'UPDATE', 'CONTACT', row.id, previous, row);
        }
      }
      return id ? tx.clientContact.update({ where: { id }, data }) :
        tx.clientContact.create({ data: { ...data, ...createFields, name: (dto as ContactDto).name } });
    }
    if (kind === 'addresses') {
      const dto = fields as UpdateAddressDto;
      const old = before as ClientAddress | undefined;
      const billing = dto.billing ?? old?.billing ?? false;
      const shipping = dto.shipping ?? old?.shipping ?? false;
      if ((dto.defaultBilling && !billing) || (dto.defaultShipping && !shipping))
        throw new BadRequestException('A default address must have the matching billing or shipping designation.');
      const data = { ...dto, ...auditFields,
        defaultBilling: billing ? dto.defaultBilling : false, defaultShipping: shipping ? dto.defaultShipping : false };
      for (const flag of ['isPrimary', 'defaultBilling', 'defaultShipping'] as const) {
        if (!data[flag]) continue;
        this.requireActive(before);
        const previous = await tx.clientAddress.findFirst({ where: { ...others, [flag]: true } });
        if (previous) {
          const row = await tx.clientAddress.update({
            where: { id: previous.id }, data: { [flag]: false, ...auditFields },
          });
          await this.db.record(tx, actor, clientId, 'UPDATE', 'ADDRESS', row.id, previous, row);
        }
      }
      const { label, line1, city, country } = dto as AddressDto;
      return id ? tx.clientAddress.update({ where: { id }, data }) :
        tx.clientAddress.create({ data: { ...data, ...createFields, label, line1, city, country } });
    }
    const { isManager } = fields as UpdateAssignmentDto;
    const previous = isManager ? await tx.clientAssignment.findFirst({ where: { ...others, isManager: true } }) : null;
    if (isManager) {
      this.requireActive(before);
      if (previous) {
        const row = await tx.clientAssignment.update({
          where: { id: previous.id }, data: { isManager: false, ...auditFields },
        });
        await this.db.record(tx, actor, clientId, 'UPDATE', 'ASSIGNMENT', row.id, previous, row);
      }
    }
    const assigned = id ? await tx.clientAssignment.update({ where: { id }, data: { isManager, ...auditFields } }) :
      await tx.clientAssignment.create({ data: { isManager, ...createFields, employeeId: (fields as AssignmentDto).employeeId } });
    if (assigned.status === 'ACTIVE' && (previous || !id || (isManager && !(before as ClientAssignment).isManager))) {
      await tx.notificationEvent.create({ data: { id: randomUUID(), module: 'clients', recordId: clientId, sourceId: assigned.id,
        kind: previous || id ? 'clients.reassigned' : 'clients.assigned', context: { status: assigned.status } } });
    }
    return assigned;
  }

  change(actor: ClientActor, clientId: string, kind: ChildKind,
    fields: ContactDto | UpdateContactDto | AddressDto | UpdateAddressDto | AssignmentDto | UpdateAssignmentDto, id?: string) {
    return this.db.write(async (tx) => {
      const parent = await this.access.parent(tx, actor, clientId, permissions[kind], 'current', true);
      const before = id ? await this.find(tx, clientId, id, kind, false) : undefined;
      if (kind === 'assignments') {
        await this.access.employee(tx, parent.departmentId,
          before ? (before as ClientAssignment).employeeId : (fields as AssignmentDto).employeeId);
      }
      const row = await this.save(tx, actor, clientId, kind, fields, before);
      await this.db.record(tx, actor, clientId, before ? 'UPDATE' : 'CREATE', entities[kind], row.id, before, row);
      return row;
    });
  }

  private requireActive(before?: Child) {
    if (before?.status === 'INACTIVE') throw new BadRequestException('Activate the record before promoting it.');
  }

  lifecycle(actor: ClientActor, clientId: string, kind: ChildKind, id: string,
    action: 'DELETE' | 'RESTORE' | 'STATUS_CHANGE', status?: RecordStatus) {
    return this.db.write(async (tx) => {
      const parent = await this.access.parent(tx, actor, clientId, permissions[kind], 'current', true);
      const restore = action === 'RESTORE';
      if (restore) {
        await this.access.parent(tx, actor, clientId, p.restore);
        await this.access.parent(tx, actor, clientId, p.archived);
      }
      if (action === 'DELETE') await this.access.parent(tx, actor, clientId, p.archive);
      const before = await this.find(tx, clientId, id, kind, restore);
      if (kind === 'assignments' && (restore || status === 'ACTIVE'))
        await this.access.employee(tx, parent.departmentId, (before as ClientAssignment).employeeId);
      const data = { updatedById: actor.sub, ...(restore ? { deletedAt: null, deletedById: null } :
        action === 'DELETE' ? { deletedAt: new Date(), deletedById: actor.sub } : { status }) };
      const where = { id };
      const clear = status === 'INACTIVE' ? false : undefined;
      const row = kind === 'contacts' ?
        await tx.clientContact.update({ where, data: { ...data, isPrimary: clear } }) :
        kind === 'addresses' ?
          await tx.clientAddress.update({ where, data: { ...data, isPrimary: clear, defaultBilling: clear, defaultShipping: clear } }) :
          await tx.clientAssignment.update({ where, data: { ...data, isManager: clear } });
      await this.db.record(tx, actor, clientId, action, entities[kind], id, before, row);
      return row;
    });
  }
}
