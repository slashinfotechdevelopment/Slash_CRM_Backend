import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { allPaymentPermissions, opsBase, paymentFixture } from './phase13-fixture';
import { createPhase83Fixture } from './phase83-fixture';

jest.setTimeout(120000);
const root = '/api/insights';
const current = '2026-09-22';
const day = new Date(current + 'T00:00:00Z');
const period = { period: 'custom', from: current, to: current };
const guarded = () => expect(process.env.DB_NAME).toMatch(/^slash_legacy_test_phase16_restore_[a-f0-9]{12}$/);
const key = () => randomUUID().replaceAll('-', '').padEnd(64, '0');

it('dates Payment collections before checking the page limit and includes IST cheque clearance', async () => {
  guarded();
  const f = await paymentFixture();
  try {
    for (const permission of [...allPaymentPermissions, 'insights.reports']) await f.grant(f.manager.id, permission);
    const older = new Date('2024-05-22T00:00:00Z');
    const earlierThisYear = new Date('2026-01-18T00:00:00Z');
    const items = Array.from({ length: 5206 }, (_, index) => {
      const cheque = index === 5205;
      const effectiveDate = index < 5001 ? older : index < 5204 ? earlierThisYear : cheque ? earlierThisYear : day;
      return {
        operationKey: key(), requestHash: key(), clientId: f.client.id, creatorId: f.manager.id,
        kind: 'INVOICE_PAYMENT' as const, status: 'CONFIRMED' as const, amount: 10, unallocatedAmount: 10, currency: 'INR',
        methodKind: cheque ? f.chequeMethod.kind : f.cashMethod.kind,
        paymentMethodId: cheque ? f.chequeMethod.id : f.cashMethod.id, effectiveDate, confirmedAt: effectiveDate,
        clearedAt: cheque ? new Date('2026-09-21T18:30:00Z') : null, payerDetails: {}, snapshot: {}, snapshotHash: key(),
      };
    });
    for (let start = 0; start < items.length; start += 500)
      await f.prisma.paymentRecord.createMany({ data: items.slice(start, start + 500) });
    const client = f.client.id;
    const api = f.api(f.manager.token);
    const check = async (from: string, expected: string, to = current) => {
      const start = performance.now();
      const data = (await api.get(root + '/dashboard/finance').query({ ...period, from, to, client }).expect(200)).body.data;
      const row = data.items.find((item: { key: string }) => item.key === 'finance.verified-and-approved-collections');
      expect(row.error).toBeUndefined();
      expect(row.metric.points.find((point: { label: string }) => point.label === 'Gross collected').value).toBe(expected);
      return Math.round(performance.now() - start);
    };
    const narrowMs = await check(current, '20.00');
    const broadMs = await check('2026-01-01', '2050.00');
    const fullWindow = '2024-05-22';
    const selectedWindowMs = await check(fullWindow, '50010.00', fullWindow);
    const official = (await api.get(opsBase + 'reports/collections')
      .query({ from: fullWindow, to: fullWindow, clientId: client }).expect(200)).body.data.summary;
    expect(official).toMatchObject({ confirmedCount: 5001, grossCollected: '50010.00', netCashRetained: '50010.00' });
    const details = (await api.get(root + '/reports/payments')
      .query({ ...period, from: fullWindow, to: fullWindow, client }).expect(200)).body.data;
    expect(details.total).toBe(5001);
    console.log('P5_PAYMENT_VOLUME', { lifetime: items.length, narrowMs, broadMs, selectedWindowMs, selectedPayments: official.confirmedCount });
  } finally {
    await f.close();
  }
});

it('returns events and deliveries across 20,000 records with exact totals and repeatable filtered pages', async () => {
  guarded();
  const f = await createPhase83Fixture();
  try {
    for (const permission of ['leads.view', 'insights.reports', 'notification_center.history']) await f.grant(f.manager.id, permission);
    const nonce = randomUUID().replaceAll('-', '').slice(0, 12);
    const phone = '91' + String(parseInt(nonce.slice(0, 7), 16)).slice(-8).padStart(8, '0');
    const lead = await f.prisma.lead.create({ data: {
      leadCode: 'P3' + nonce, leadName: 'Isolated notification lead', phone, normalizedPhone: phone, leadDate: day,
      departmentId: f.valid.departmentId, createdById: f.manager.id,
    } });
    const rule = await f.prisma.notificationRule.create({ data: { name: 'P3 ' + nonce, eventType: 'leads.created',
      active: false, channels: ['IN_APP', 'EMAIL'], recipients: ['ASSIGNEE'], conditions: {}, templateIds: {} } });
    const total = 20000;
    for (let start = 0; start < total; start += 500) {
      const events = Array.from({ length: 500 }, (_, offset) => {
        const index = start + offset;
        return { id: 'p3e' + nonce + index, kind: index % 2 ? 'leads.created' : 'leads.assigned',
          module: 'leads', recordId: lead.id, occurredAt: new Date(+day + index * 10) };
      });
      await f.prisma.notificationEvent.createMany({ data: events });
      await f.prisma.notificationDelivery.createMany({ data: events.map((event, index) => ({
        id: 'p3d' + nonce + (start + index), dedupKey: key(), eventId: event.id, eventType: event.kind,
        module: event.module, recordId: lead.id, eventAt: event.occurredAt, dueAt: event.occurredAt, ruleId: rule.id,
        ruleVersion: 1, recipientId: f.manager.id, recipientKind: 'USER',
        channel: index % 2 ? 'IN_APP' : 'EMAIL', state: index % 2 ? 'IN_APP_AVAILABLE' : 'SMTP_ACCEPTED',
        mandatory: false, attempts: 1,
      })) });
    }
    const api = f.api(f.manager.token);
    const time = performance.now();
    const dashboard = (await api.get(root + '/dashboard/notifications').query({ ...period, module: 'leads' }).expect(200)).body.data;
    const recorded = dashboard.items.find((item: { key: string }) => item.key === 'notifications.recorded-events');
    expect(recorded.error).toBeUndefined();
    expect(recorded.metric.points[0].value).toBe(total);
    const deliver = dashboard.items.find((item: { key: string }) => item.key === 'notifications.channel-and-module-distribution');
    expect(deliver.metric.points[0].value).toBe(total);
    const dashboardMs = Math.round(performance.now() - time);
    const query = { ...period, module: 'leads', channel: 'EMAIL', eventType: 'leads.assigned', limit: 25 };
    const get = async (page: number) =>
      (await api.get(root + '/reports/notifications').query({ ...query, page }).expect(200)).body.data;
    const first = await get(1), second = await get(2);
    expect(first.total).toBe(10000);
    expect(second.total).toBe(10000);
    expect(first.rows).toHaveLength(25);
    expect(second.rows).toHaveLength(25);
    expect(new Set([...first.rows, ...second.rows].map(row => row.Event)).size).toBe(50);
    expect(first.rows.every((row: { Channel: string }) => row.Channel === 'EMAIL')).toBe(true);
    const empty = (await api.get(root + '/reports/notifications').query({ ...query, module: 'support' }).expect(200)).body.data;
    expect(empty.total).toBe(0);
    await f.grant(f.manager.id, 'leads.view', 'ALL', 'DENY');
    expect((await get(1)).total).toBe(0);
    console.log('P3_NOTIFICATION_VOLUME', { events: total, deliveries: total, dashboardMs });
  } finally {
    await f.app.close();
  }
});
