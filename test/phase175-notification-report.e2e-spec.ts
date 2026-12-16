import { createHash, randomUUID } from 'node:crypto';
import { createPhase83Fixture } from './phase83-fixture';

jest.setTimeout(120000);

it('keeps exact notification totals, tied page ordering and current source authorization across grouped and streamed reads', async () => {
  expect(process.env.DB_NAME).toMatch(/^slash_legacy_test_phase16_restore_[a-f0-9]{12}$/);
  const f = await createPhase83Fixture();
  const iso = '2025-05-12';
  const day = new Date(iso + 'T00:00:00Z');
  const nonce = randomUUID().replaceAll('-', '').slice(0, 8);
  try {
    await f.grant(f.manager.id, 'insights.reports');
    await f.grant(f.manager.id, 'notification_center.history');
    await f.grant(f.manager.id, 'leads.view', 'OWN');
    const digits = String(parseInt(nonce.slice(0, 7), 16)).padStart(9, '0');
    const leads = Array.from({ length: 505 }, (_, index) => ({
      id: 'p175l' + nonce + index, leadCode: 'P175-' + nonce + '-' + index, leadName: 'Acceptance Lead ' + index,
      phone: digits + index, normalizedPhone: digits + index, leadDate: day, departmentId: f.valid.departmentId,
      createdById: index === 0 ? f.stranger.id : f.manager.id,
    }));
    await f.prisma.lead.createMany({ data: leads });
    const rule = await f.prisma.notificationRule.create({ data: { name: 'P175 ' + nonce, eventType: 'leads.created',
      channels: [], recipients: [], conditions: {}, templateIds: {} } });
    await f.prisma.notificationDelivery.createMany({
      data: leads.map((lead, index) => ({
        id: 'p175d' + nonce + String(index).padStart(4, '0'), recordId: lead.id,
        dedupKey: createHash('sha256').update(lead.id).digest('hex'), eventId: 'event-' + lead.id,
        eventType: index % 2 ? 'leads.assigned' : 'leads.created', module: 'leads',
        eventAt: day, dueAt: day, ruleId: rule.id, ruleVersion: 1, recipientId: f.manager.id, recipientKind: 'USER',
        channel: 'IN_APP', state: 'IN_APP_AVAILABLE', mandatory: false, attempts: index,
        purgedAt: index === 504 ? day : null,
      })),
    });
    await f.prisma.notificationDelivery.create({ data: {
      id: 'p175v' + nonce, recordId: leads[1].id.toUpperCase(), dedupKey: createHash('sha256').update(nonce).digest('hex'),
      eventId: 'variant-' + leads[1].id, eventType: 'leads.assigned', module: 'leads',
      eventAt: day, dueAt: day, ruleId: rule.id, ruleVersion: 1, recipientId: f.manager.id, recipientKind: 'USER',
      channel: 'IN_APP', state: 'IN_APP_AVAILABLE', mandatory: false, attempts: 10000,
    } });
    const report = '/api/insights/reports/notifications';
    const query = { period: 'custom', from: iso, to: iso, limit: 3, module: 'leads', channel: 'IN_APP' };
    const read = async (filters: Record<string, string | number>) =>
      (await f.api().get(report).query({ ...query, ...filters }).expect(200)).body.data;
    const streamed = await read({ page: 2 });
    expect(streamed.total).toBe(503);
    expect(streamed.rows.map((row: { Attempts: number }) => row.Attempts)).toEqual([500, 499, 498]);
    expect(streamed.summary).toEqual([{ label: 'Recorded attempts', value: 126756 }]);

    const grouped = await read({ page: 2, eventType: 'leads.assigned' });
    expect(grouped.total).toBe(252);
    expect(grouped.rows.map((row: { Attempts: number }) => row.Attempts)).toEqual([497, 495, 493]);
    expect(grouped.summary).toEqual([{ label: 'Recorded attempts', value: 63504 }]);

    await f.grant(f.manager.id, 'leads.view', 'ALL', 'DENY');
    const denied = await read({ page: 1, eventType: 'leads.assigned' });
    expect(denied).toMatchObject({ total: 0, rows: [], summary: [{ label: 'Recorded attempts', value: 0 }] });
  } finally {
    await f.app.close();
  }
});

