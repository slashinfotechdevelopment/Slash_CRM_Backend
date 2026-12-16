import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import type { NotificationDelivery, Prisma } from '../../../generated/prisma/client';
import { CatalogAccessService } from '../../catalog/services/catalog-access.service';
import { choice, dateOnly, idText, object, pageNumbers } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { permission as p } from '../utils/notification-config-input.util';
import { notifyPolicy } from './notification-config.service';
import { deliveryEvent, modules } from '../repositories/notification-events.repository';
import { NotificationRecipientsService } from './notification-recipients.service';
import { NotificationRecordsService, type RecordContext } from './notification-records.service';

const day = 86_400_000;
const own = (actor: Actor): Prisma.NotificationDeliveryWhereInput => ({
  recipientId: actor.sub, recipientKind: 'USER', channel: 'IN_APP', state: 'IN_APP_AVAILABLE', purgedAt: null,
});
const order = [{ eventAt: 'desc' }, { id: 'desc' }] satisfies Prisma.NotificationDeliveryOrderByWithRelationInput[];

@Injectable()
export class NotificationInboxService {
  constructor(private readonly db: PrismaService, private readonly grants: CatalogAccessService,
    private readonly records: NotificationRecordsService, private readonly recipients: NotificationRecipientsService) {}

  async authorized(tx: Tx, row: NotificationDelivery) {
    const event = deliveryEvent(row);
    const context = await this.records.load(tx, event);
    return context && await this.recipients.eligible(tx, { id: row.recipientId, kind: 'USER' }, event, context) ? context : null;
  }

  list(actor: Actor, input: unknown) {
    const query = object(input, ['page', 'limit', 'module', 'status', 'archive', 'from', 'to']);
    const { page, size, skip } = pageNumbers(query.page, query.limit);
    const from = query.from === undefined ? undefined : dateOnly(query.from, 'from date');
    const to = query.to === undefined ? undefined : new Date(dateOnly(query.to, 'to date').valueOf() + day);
    const module = query.module === undefined ? undefined : choice(query.module, modules, 'notification module');
    const archived = query.archive === undefined ? false : choice(query.archive, ['active', 'archived'] as const, 'archive') === 'archived';
    const status = query.status === undefined ? undefined : choice(query.status, ['read', 'unread'] as const, 'read status');
    return this.db.$transaction(async tx => {
      await this.grants.resolve(tx, actor, p.view, 'execution');
      const rows = await this.visible(tx, { ...own(actor), module, archivedAt: archived ? { not: null } : null,
        readAt: status === 'unread' ? null : status === 'read' ? { not: null } : undefined, eventAt: { gte: from, lt: to } });
      const items = await Promise.all(rows.slice(skip, skip + size).map(async ({ row, context }) => ({
        id: row.id, title: row.title, message: row.message, module: row.module, eventType: row.eventType, eventAt: row.eventAt,
        readAt: row.readAt, archivedAt: row.archivedAt,
        path: await this.recipients.destination(tx, row.recipientId, deliveryEvent(row), context),
      })));
      return { total: rows.length, page, size, items };
    });
  }

  count(actor: Actor, transaction?: Tx) {
    const read = async (tx: Tx) => {
      await this.grants.resolve(tx, actor, p.view, 'execution');
      const unread = await this.visible(tx, { ...own(actor), readAt: null, archivedAt: null });
      return { unread: unread.length, pollSeconds: (await notifyPolicy(tx)).pollSeconds };
    };
    return transaction ? read(transaction) : this.db.$transaction(read);
  }

  async dashboard(actor: Actor, tx: Tx) {
    await this.grants.resolve(tx, actor, p.view, 'execution');
    let unread = 0;
    const recent: { kind: string; eventAt: Date }[] = [];
    for await (const { row } of this.scan(tx, { ...own(actor), archivedAt: null })) {
      if (row.readAt === null) unread++;
      if (recent.length < 5) recent.push({ kind: row.eventType, eventAt: row.eventAt });
    }
    return { unread, recent };
  }

  change(actor: Actor, id: string, action: string) {
    const mode = choice(action, ['read','unread','archive','restore','open'] as const, 'notification action');
    return this.db.$transaction(async tx => {
      await this.grants.resolve(tx, actor, p.view, 'execution');
      const row = await tx.notificationDelivery.findFirst({ where: { ...own(actor), id: idText(id) } });
      const record = row && await this.authorized(tx, row);
      if (!row || !record) throw new NotFoundException('Notification is unavailable.');
      if (mode === 'open') return { path: await this.recipients.destination(tx, row.recipientId, deliveryEvent(row), record) };
      const at = new Date();
      const data = mode === 'archive' ? { archivedAt: at } : mode === 'restore' ? { archivedAt: null } :
        mode === 'read' ? { readAt: at } : { readAt: null };
      const saved = await tx.notificationDelivery.updateMany({ where: { ...own(actor), id: row.id }, data });
      if (!saved.count) throw new NotFoundException('Notification is unavailable.');
      return { id: row.id, ...data };
    });
  }

  readAll(actor: Actor) {
    return this.db.$transaction(async tx => {
      await this.grants.resolve(tx, actor, p.view, 'execution');
      const where = { ...own(actor), archivedAt: null, readAt: null };
      const matched = await this.visible(tx, where);
      const changed = await tx.notificationDelivery.updateMany({ where: { ...where, id: { in: matched.map(({ row }) => row.id) } },
        data: { readAt: new Date() } });
      return { updated: changed.count };
    });
  }

  private async visible(tx: Tx, where: Prisma.NotificationDeliveryWhereInput) {
    const visible: { row: NotificationDelivery; context: RecordContext }[] = [];
    for await (const row of this.scan(tx, where)) visible.push(row);
    return visible;
  }

  private async* scan(tx: Tx, where: Prisma.NotificationDeliveryWhereInput) {
    const cached = new Map<string, RecordContext | null>();
    let cursor: string | undefined;
    do {
      const batch = await tx.notificationDelivery.findMany({ where, orderBy: order, take: 100,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });
      for (const row of batch) {
        const key = JSON.stringify([row.recipientId, row.module, row.eventType, row.recordId, row.sourceId, row.context]);
        let context = cached.get(key);
        if (context === undefined) {
          context = await this.authorized(tx, row);
          if (cached.size < 2000) cached.set(key, context);
        }
        if (context) yield { row, context };
      }
      cursor = batch.length === 100 ? batch[batch.length - 1].id : undefined;
    } while (cursor);
  }
}
