import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { SupportStatus } from '../../../generated/prisma/enums';
import { PrismaService } from '../../../database/prisma.service';
import { choice, idText, integer, nullableText, object, requiredText, bad } from '../../settings/utils/settings-input.util';
import { SettingsStoreService, type Actor, type Tx } from '../../settings/services/settings-store.service';
import { SupportAccessService } from './support-access.service';
import { supportPermissions as p } from '../constants/support-permissions.constants';

const statuses = Object.values(SupportStatus);
const defaults = { id: 1, submissionDays: 7, trackingDays: 30, reopeningDays: 7 };
const kindList = ['categories', 'priorities', 'statuses'] as const;
const order = [{ position: 'asc' }, { name: 'asc' }] as const;

@Injectable()
export class SupportSettingsService {
  constructor(private readonly db: PrismaService, private readonly store: SettingsStoreService, private readonly access: SupportAccessService) {}

  options(tx: Tx, activeOnly = true) {
    const where = activeOnly ? { active: true } : {};
    return Promise.all([
      tx.supportCategory.findMany({ where: activeOnly ? { ...where, OR: [{ parentId: null }, { parent: { active: true } }] } : {}, orderBy: [...order] }),
      tx.supportPriority.findMany({ where, orderBy: [...order] }),
      tx.supportStatusDisplay.findMany({ orderBy: [...order] }),
    ]).then(([categories, priorities, saved]) => ({
      categories, priorities,
      statuses: statuses.map((status, position) => saved.find(row => row.status === status) ??
        { status, name: status.toLowerCase().replace(/_/g, ' '), color: null, active: true, position })
        .sort((a, b) => a.position - b.position),
    }));
  }

  catalogue(actor: Actor, mode: string | undefined) {
    if (mode === 'manage') return this.store.read(actor, p.settings, async tx => ({
      ...await this.options(tx, false), policy: await this.policy(tx),
    }));
    return this.db.$transaction(async tx => {
      await this.access.grant(tx, actor, p.view);
      return this.options(tx);
    });
  }

  async policy(tx: Tx) {
    return await tx.supportPolicy.findUnique({ where: { id: 1 } }) ?? defaults;
  }

  changePolicy(actor: Actor, input: unknown) {
    const values = object(input, ['submissionDays', 'trackingDays', 'reopeningDays']);
    const data = {
      submissionDays: integer(values.submissionDays, 'submission days', 1, 90),
      trackingDays: integer(values.trackingDays, 'tracking days', 1, 365),
      reopeningDays: integer(values.reopeningDays, 'reopening days', 0, 90),
    };
    return this.store.write(actor, p.settings, async tx => {
      const policy = await tx.supportPolicy.upsert({ where: { id: 1 }, create: data, update: data });
      await this.audit(tx, actor, 'policy', '1', true);
      return policy;
    });
  }

  save(actor: Actor, kindInput: string, key: string, input: unknown) {
    const kind = choice(kindInput, kindList, 'support master');
    const body = object(input, ['name', 'color', 'active', 'position', ...(kind === 'categories' ? ['parentId'] : [])]);
    if (typeof body.active !== 'boolean') bad('active status');
    const data = {
      name: requiredText(body.name, 'display name', 100),
      color: nullableText(body.color, 'display color', 7, /^#[a-f0-9]{6}$/i),
      active: body.active,
      position: integer(body.position, 'display order', 0, 10000),
    };
    return this.store.write(actor, p.settings, async tx => {
      if (kind === 'statuses') {
        const status = choice(key, statuses, 'ticket status');
        const row = await tx.supportStatusDisplay.upsert({ where: { status }, create: { status, ...data }, update: data });
        await this.audit(tx, actor, kind, status, true);
        return row;
      }
      const id = key === 'new' ? null : idText(key);
      if (kind === 'priorities') {
        if (id && !await tx.supportPriority.count({ where: { id } })) throw new NotFoundException('Priority is unavailable.');
        const row = id ? await tx.supportPriority.update({ where: { id }, data }) : await tx.supportPriority.create({ data });
        await this.audit(tx, actor, kind, row.id, !!id);
        return row;
      }
      const parentId = body.parentId ? idText(body.parentId) : null;
      if (id) {
        const existing = await tx.supportCategory.findUnique({ where: { id } });
        if (!existing) throw new NotFoundException('Category is unavailable.');
        if (existing.parentId !== parentId) throw new ConflictException('A saved category keeps its original parent.');
      }
      if (parentId && !await tx.supportCategory.count({ where: { id: parentId, parentId: null, ...(data.active ? { active: true } : {}) } })) {
        throw new ConflictException('Choose a valid parent category.');
      }
      if (await tx.supportCategory.count({ where: { parentId, name: data.name, ...(id ? { id: { not: id } } : {}) } })) {
        throw new ConflictException('This category name already exists under the same parent.');
      }
      const result = id ? await tx.supportCategory.update({ where: { id }, data }) : await tx.supportCategory.create({ data: { ...data, parentId } });
      await this.audit(tx, actor, kind, result.id, !!id);
      return result;
    });
  }

  private audit(tx: Tx, actor: Actor, kind: string, id: string, existing: boolean) {
    return tx.auditLog.create({ data: { module: 'support', entityType: 'SUPPORT_CONFIGURATION', entityId: id,
      actorUserId: actor.sub, action: existing ? 'UPDATE' : 'CREATE', newValues: { kind } } });
  }
}
