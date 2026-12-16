import { Injectable } from '@nestjs/common';
import { externalEnabled, notifyPolicy, workerEnabled } from '../../notifications/services/notification-config.service';
import { eventLabel } from '../../notifications/repositories/notification-events.repository';
import { NotificationInboxService } from '../../notifications/services/notification-inbox.service';
import { points, type Report } from '../types/insight-contract.types';
import { iso, wants, type Metrics, type QueryContext, type ReportContext, type WidgetContext } from '../utils/insight-query.util';
import { NotificationSourceScopeRepository } from './notification-source-scope.repository';
import { countEvents, createDeliveryTotals, visibleDeliveries, visibleEvents } from './notification-report-scan.repository';
import { groupedDeliveries, groupedDeliveryPage, groupedEventCount } from './notification-report-aggregate.repository';
const states = {
  pending: ['PENDING', 'SCHEDULED'], processing: ['PROCESSING'], 'in-app': ['IN_APP_AVAILABLE'],
  smtp: ['SMTP_ACCEPTED'], failed: ['FAILED'], retry: ['RETRY_SCHEDULED'], suppressed: ['SUPPRESSED'], uncertain: ['UNCERTAIN'],
} as const;
const label = (state: string) => state === 'SMTP_ACCEPTED' ? 'Accepted by the email provider' : state;

@Injectable()
export class NotificationMetricsRepository {
  constructor(private readonly inbox: NotificationInboxService) {}

  async personal(c: WidgetContext): Promise<Metrics> {
    const count = await this.inbox.dashboard(c.actor, c.tx);
    return { unread: { points: [...points({ Unread: count.unread }),
      ...count.recent.map(row => ({ label: eventLabel(row.kind), value: iso(row.eventAt) }))], links: [{ label: 'My Notifications', path: '/notifications' }] } };
  }

  async history(c: WidgetContext): Promise<Metrics> {
    const result: Metrics = {};
    const visibility = new NotificationSourceScopeRepository(c);
    if (wants(c, 'events')) {
      const count = async (range: QueryContext['period']['timestamps']) =>
        await groupedEventCount(c, range, visibility) ?? countEvents(c, range, visibility);
      const [current, prior] = await Promise.all([count(c.period.timestamps), count(c.period.previousTimestamps)]);
      result.events = { points: points({ 'Recorded events': current }), previous: points({ 'Recorded events': prior }) };
    }
    const deliveries = async (range: QueryContext['period']['timestamps']) => {
      const totals = createDeliveryTotals();
      const grouped = await groupedDeliveries(c, range, visibility);
      if (grouped) {
        for (const row of grouped) totals.add(row, row.count);
      } else {
        for await (const batch of visibleDeliveries(c, range, visibility)) {
          for (const row of batch) totals.add(row);
        }
      }
      return totals.summary();
    };
    const current = await deliveries(c.period.timestamps);
    const prior = await deliveries(c.period.previousTimestamps);
    const groupedPoints = (summary: typeof current) => [...points({ Deliveries: summary.count }),
      [...summary.groups.values()].map(({ module, channel, state, count }) => ({
        value: count, label: [module, channel, label(state)].join(' / '), filter: { module, channel, status: state },
      })).sort((a, b) => a.label.localeCompare(b.label))].flat();
    result.deliveries = { points: groupedPoints(current), previous: groupedPoints(prior) };
    result.attempts = { points: points({ 'Recorded attempts': current.attempts }),
      previous: points({ 'Recorded attempts': prior.attempts }) };
    for (const [key, list] of Object.entries(states)) {
      const byState = (totals: typeof current) => list.map(state => ({ label: label(state), value: totals.states.get(state) ?? 0, filter: { status: state } }));
      result[key] = { points: byState(current), previous: byState(prior) };
    }
    return result;
  }

  async report(c: ReportContext): Promise<Report> {
    const rows: Report['rows'] = [];
    let total = 0;
    const visibility = new NotificationSourceScopeRepository(c);
    if (c.measure === 'events') {
      const count = await groupedEventCount(c, c.period.timestamps, visibility);
      if (count === 0 || count !== undefined && c.skip >= count) return { total: count, rows };
      for await (const batch of visibleEvents(c, c.period.timestamps, visibility)) {
        for (const row of batch) {
          if (total >= c.skip && rows.length < c.size)
            rows.push({ Event: iso(row.occurredAt), Module: row.module, 'Event type': row.kind });
          total++;
        }
        if (count !== undefined && rows.length >= c.size) break;
      }
      return { total: count ?? total, rows };
    }
    const allowed = c.measure ? states[c.measure as keyof typeof states] : undefined;
    const grouped = await groupedDeliveries(c, c.period.timestamps, visibility, allowed);
    const display = (row: { eventAt: Date; module: string; eventType: string; channel: string; state: string; attempts: number }) => ({
      Event: iso(row.eventAt), Module: row.module, 'Event type': row.eventType,
      Channel: row.channel, State: label(row.state), Attempts: row.attempts,
    });
    let attempts = 0;
    if (grouped) {
      for (const row of grouped) {
        total += row.count;
        attempts += row.attempts;
      }
      if (c.skip < total && c.size > 0) {
        const page = await groupedDeliveryPage(c, c.period.timestamps, grouped, allowed);
        rows.push(...page.map(display));
      }
    } else {
      for await (const batch of visibleDeliveries(c, c.period.timestamps, visibility)) {
        for (const row of batch) {
          if (allowed && !(allowed as readonly string[]).includes(row.state)) continue;
          attempts += row.attempts;
          if (total >= c.skip && rows.length < c.size) rows.push(display(row));
          total++;
        }
      }
    }
    return { total, rows, summary: points({ 'Recorded attempts': attempts }) };
  }
}

export async function notificationSettings(c: WidgetContext): Promise<Metrics> {
  const { tx, grants } = c;
  const policy = await notifyPolicy(tx);
  const toLabel = (enabled: boolean) => enabled ? 'Enabled' : 'Disabled';
  const result: Metrics = { policy: { points: points({
    Processing: toLabel(policy.processingEnabled && workerEnabled()), 'External email': toLabel(policy.emailEnabled && externalEnabled()),
    Retention: toLabel(policy.retentionEnabled && workerEnabled()), 'In-app': toLabel(policy.inAppEnabled),
  }) } };
  if (wants(c, 'rules')) result.rules = { points: points({
    'Active rules': grants.scope('notification_center.rules') === 'ALL' ?
      await tx.notificationRule.count({ where: { active: true } }) : null,
    'Active reminders': grants.scope('notification_center.reminders') === 'ALL' ?
      await tx.notificationReminder.count({ where: { active: true } }) : null,
  }) };
  return result;
}
