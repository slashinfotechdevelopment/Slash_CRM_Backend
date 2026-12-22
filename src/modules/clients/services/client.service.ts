import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { Client, Prisma } from '../../../generated/prisma/client';
import { CatalogCodeService } from '../../catalog/services/catalog-code.service';
import { catalogPage } from '../../catalog/services/catalog-persistence.service';
import type { CatalogPageDto } from '../../catalog/dto/catalog.dto';
import { normalizePhoneNumber } from '../../leads/utils/lead-phone.util';
import { active, ClientAccessService, type ClientActor, departmentLabel, employeeFilter, type Tx, userLabel } from './client-access.service';
import { clientPermissions as p } from '../constants/client-permissions.constants';
import { ClientPersistenceService } from './client-persistence.service';
import type { ClientPageDto, CreateClientDto, ManualActivityDto, UpdateClientDto } from '../dto/client.dto';

export const pageArguments = (query: CatalogPageDto) => ({
  skip: (query.page - 1) * query.limit, take: query.limit,
});
export const emailValue = (email?: string | null) => email?.toLowerCase() ?? email;
export const phoneValue = (phone?: string | null) =>
  phone === undefined ? undefined : phone ? normalizePhoneNumber(phone) : null;

@Injectable()
export class ClientService {
  constructor(private readonly db: ClientPersistenceService, private readonly access: ClientAccessService,
    private readonly codes: CatalogCodeService) {}

  list(actor: ClientActor, query: ClientPageDto, mode: 'current' | 'archived' | 'lookup') {
    return this.db.read(async (tx) => {
      const scopes = [this.access.where(await this.access.grant(tx, actor, p.view))];
      if (mode === 'archived') scopes.push(this.access.where(await this.access.grant(tx, actor, p.archived)));
      const where: Prisma.ClientWhereInput = {
        AND: scopes, deletedAt: mode === 'archived' ? { not: null } : null,
        status: mode === 'lookup' ? 'ACTIVE' : query.status, type: query.type, departmentId: query.departmentId,
        OR: query.search ? ['code', 'displayName', 'legalName', 'individualName', 'email', 'phone', 'gstin']
          .map((field) => ({ [field]: { contains: query.search } })) : undefined,
      };
      const label = { id: true, code: true, displayName: true, type: true } as const;
      const rows = await tx.client.findMany({
        where, ...pageArguments(query), orderBy: [{ [query.sortBy]: query.sortOrder }, { id: 'asc' }],
        select: mode === 'lookup' ? label : {
          ...label, status: true, deletedAt: true, department: { select: departmentLabel },
          assignments: { where: { ...active, isManager: true }, select: { employee: { select: userLabel } }, take: 1 },
        },
      });
      return catalogPage(rows, await tx.client.count({ where }), query);
    });
  }

  detail(actor: ClientActor, id: string, archived: boolean) {
    return this.db.read(async (tx) => {
      const client = await this.access.parent(tx, actor, id, p.view, archived ? 'archived' : 'current');
      const actions = {
        contacts: p.contacts, addresses: p.addresses, assignments: p.assign,
        viewArchived: p.archived, archive: p.archive, restore: p.restore,
      };
      const [department, entries] = await Promise.all([
        tx.department.findUnique({ where: { id: client.departmentId }, select: departmentLabel }),
        Promise.all(Object.entries(actions).map(async ([action, permission]) =>
          [action, !archived && await this.access.allowsParentAction(tx, actor, id, permission)] as const)),
      ]);
      return { ...client, department, sectionActions: Object.fromEntries(entries) };
    });
  }

  private fields(dto: UpdateClientDto, before?: Client) {
    const type = dto.type ?? before?.type;
    if (type === 'INDIVIDUAL' && !(dto.individualName === undefined ? before?.individualName : dto.individualName))
      throw new BadRequestException('Individual name is required.');
    if (type === 'COMPANY' && !(dto.legalName === undefined ? before?.legalName : dto.legalName))
      throw new BadRequestException('Company legal name is required.');
    if (type === 'INDIVIDUAL' && (dto.legalName || dto.gstin))
      throw new BadRequestException('Company legal name and GSTIN require a company client.');
    return {
      ...dto, email: emailValue(dto.email), alternateEmail: emailValue(dto.alternateEmail),
      phone: phoneValue(dto.phone), alternatePhone: phoneValue(dto.alternatePhone),
      individualName: type === 'COMPANY' ? null : dto.individualName,
      legalName: type === 'INDIVIDUAL' ? null : dto.legalName,
      gstin: type === 'INDIVIDUAL' ? null : dto.gstin,
    };
  }

  private warnings(tx: Tx, row: Client, visibility: Prisma.ClientWhereInput) {
    const OR: Prisma.ClientWhereInput[] = [];
    for (const email of [row.email, row.alternateEmail]) if (email) OR.push({ email }, { alternateEmail: email });
    for (const phone of [row.phone, row.alternatePhone]) if (phone) OR.push({ phone }, { alternatePhone: phone });
    if (!OR.length) return [];
    return tx.client.findMany({
      where: { id: { not: row.id }, deletedAt: null, AND: [visibility], OR },
      select: { id: true, code: true, displayName: true }, take: 10, orderBy: { id: 'asc' },
    });
  }

  save(actor: ClientActor, dto: CreateClientDto | UpdateClientDto, id?: string) {
    return this.db.write(async (tx) => {
      const view = await this.access.grant(tx, actor, p.view);
      if (!id) {
        const row = await this.createInTransaction(tx, actor, dto as CreateClientDto);
        const client = row;
        return { ...client, duplicates: await this.warnings(tx, row, this.access.where(view)) };
      }
      const before = await this.access.parent(tx, actor, id, p.update, 'current', true);
      const { departmentId: _departmentId, ...input } = dto as CreateClientDto;
      const fields = this.fields(input, before);
      if (fields.gstin && await tx.client.count({
        where: { gstin: fields.gstin, id: { not: before?.id } },
      })) throw new ConflictException('GSTIN is already in use.');
      const row = await tx.client.update({ where: { id }, data: { ...fields, updatedById: actor.sub } });
      await this.db.record(tx, actor, row.id, 'UPDATE', 'CLIENT', row.id, before, row);
      const client = row;
      return { ...client, duplicates: await this.warnings(tx, row, this.access.where(view)) };
    });
  }

  async createInTransaction(tx: Tx, actor: ClientActor, dto: CreateClientDto, requireVisible = false) {
    const view = await this.access.grant(tx, actor, p.view);
    const create = await this.access.grant(tx, actor, p.create);
    const { departmentId, ...input } = dto;
    await this.access.destination(tx, create, departmentId, true);
    const fields = this.fields(input);
    if (fields.gstin && await tx.client.count({ where: { gstin: fields.gstin } }))
      throw new ConflictException('GSTIN is already in use.');
    const row = await tx.client.create({ data: {
      ...fields, type: input.type, displayName: input.displayName,
      departmentId, code: await this.codes.nextCode(tx, 'CLT'), createdById: actor.sub,
    } });
    if (requireVisible && !await tx.client.count({ where: { id: row.id, AND: [this.access.where(view)] } }))
      throw new ConflictException('The new client is outside your view scope.');
    await this.db.record(tx, actor, row.id, 'CREATE', 'CLIENT', row.id, undefined, row);
    return row;
  }

  lifecycle(actor: ClientActor, id: string, action: 'DELETE' | 'RESTORE' | 'STATUS_CHANGE', status?: Client['status']) {
    return this.db.write(async (tx) => {
      const permission = action === 'DELETE' ? p.archive : action === 'RESTORE' ? p.restore : p.status;
      const before = await this.access.parent(tx, actor, id, permission, action === 'RESTORE' ? 'archived' : 'current', true);
      if (action === 'DELETE' && await tx.deal.count({
        where: { clientId: id, deletedAt: null, status: { in: ['DRAFT', 'CONFIRMED'] } },
      })) throw new ConflictException('This client has open deals. Complete or cancel them before archiving.');
      if (action === 'RESTORE' || status === 'ACTIVE') {
        const department = await tx.department.findFirst({ where: { id: before.departmentId, ...active }, select: { id: true } });
        if (!department) throw new ConflictException('The owning department is inactive or archived.');
      }
      const lifecycle = action === 'STATUS_CHANGE' ? { status } :
        action === 'DELETE' ? { deletedAt: new Date(), deletedById: actor.sub } : { deletedAt: null, deletedById: null };
      const row = await tx.client.update({ where: { id }, data: { ...lifecycle, updatedById: actor.sub } });
      await this.db.record(tx, actor, id, action, 'CLIENT', id, before, row);
      return { id, status: row.status, deletedAt: row.deletedAt };
    });
  }

  move(actor: ClientActor, id: string, departmentId: string) {
    return this.db.write(async (tx) => {
      const before = await this.access.parent(tx, actor, id, p.assign, 'current', true);
      await this.access.destination(tx, await this.access.grant(tx, actor, p.assign), departmentId);
      await this.access.destination(tx, await this.access.grant(tx, actor, p.view), departmentId);

      const incompatible = await tx.clientAssignment.count({ where: {
        clientId: id, ...active, NOT: { employee: employeeFilter(departmentId) },
      } });
      if (incompatible) throw new ConflictException('Deactivate or reassign employees who are ineligible in the destination department first.');
      const row = await tx.client.update({ where: { id }, data: { departmentId, updatedById: actor.sub } });
      await this.db.record(tx, actor, id, 'UPDATE', 'CLIENT', id, before, row);
      return { id, departmentId };
    });
  }

  departments(actor: ClientActor, query: CatalogPageDto, moving: boolean) {
    return this.db.read(async (tx) => {
      const grant = await this.access.grant(tx, actor, moving ? p.assign : p.create);
      const where: Prisma.DepartmentWhereInput = { AND: [this.access.departmentScope(grant, !moving)],
        OR: query.search ? [{ name: { contains: query.search } }, { code: { contains: query.search } }] : undefined };
      return catalogPage(await tx.department.findMany({
        where, ...pageArguments(query), select: departmentLabel, orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }), await tx.department.count({ where }), query);
    });
  }

  activities(actor: ClientActor, id: string, query: CatalogPageDto, archived: boolean) {
    return this.db.read(async (tx) => {
      await this.access.parent(tx, actor, id, p.activities, archived ? 'archived' : 'current');
      const where = { module: 'clients', entityType: 'CLIENT', entityId: id };
      return catalogPage(await tx.activityLog.findMany({
        where, ...pageArguments(query), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true, action: true, description: true, createdAt: true, actor: { select: userLabel } },
      }), await tx.activityLog.count({ where }), query);
    });
  }

  addActivity(actor: ClientActor, id: string, dto: ManualActivityDto) {
    return this.db.write(async (tx) => {
      await this.access.parent(tx, actor, id, p.recordActivity, 'current', true);
      return this.db.record(tx, actor, id, 'CREATE', 'CLIENT_ACTIVITY', id, undefined, dto, dto);
    });
  }
}
