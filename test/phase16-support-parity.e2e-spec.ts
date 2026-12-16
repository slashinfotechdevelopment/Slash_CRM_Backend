import { supportPermissions } from '../src/modules/support/constants/support-permissions.constants';
import { support, supportFixture } from './phase14-fixture';

jest.setTimeout(120000);
type Metric = { key: string; error?: string; metric: { points: { label: string; value: number | string | null; drillDown?: string }[] } };

it('matches Support response, resolution and reopen metrics without returning private notes', async () => {
  const f = await supportFixture('phase16');
  try {
    for (const permissions of ['insights.reports', 'insights.export']) await f.grant(f.manager.id, permissions);
    const ticket = await f.create();
    const target = f.endpoint(ticket.id);
    const assigned = (await f.api().patch(target + '/assignment').send({ version: ticket.version,
      assigneeId: f.manager.id, departmentId: f.departmentId, reason: 'Isolated report routing' }).expect(200)).body.data;
    const current = await f.change(assigned, 'IN_PROGRESS');
    await f.api().post(target + '/replies').send({ body: 'I am working on the request.' }).expect(201);
    const privateNote = 'Private fixture note outside analytics';
    await f.api().post(target + '/notes').send({ body: privateNote }).expect(201);
    const resolved = await f.change(current, 'RESOLVED', 'Completed the isolated request.');
    const closed = await f.change(resolved, 'CLOSED');
    await f.change(closed, 'REOPENED', 'The issue returned after verification.');

    const source = (await f.api().get(support + 'dashboard').query({ clientId: f.client.id }).expect(200)).body.data;
    const reportQuery = { client: f.client.id };
    const dashboard = (await f.api().get('/api/insights/dashboard/support').query(reportQuery).expect(200)).body.data;
    const metric = (name: string, label: string) => {
      const item = (dashboard.items as Metric[]).find(row => row.key === 'support.' + name);
      expect(item?.error).toBeUndefined();
      return item?.metric.points.find(point => point.label === label)?.value;
    };
    expect(source.firstResponse.count).toBe(1);
    expect(source.resolution.cycles).toBe(1);
    expect(metric('first-public-employee-response', 'Average hours')).toBe((source.firstResponse.averageMs / 3600000).toFixed(2));
    expect(metric('resolution-elapsed-time', 'Average hours')).toBe((source.resolution.averageMs / 3600000).toFixed(2));
    expect(metric('reopen-statistics', 'Reopened cycles')).toBe(source.reopenedCycles);
    const report = (await f.api().get('/api/insights/reports/support').query(reportQuery).expect(200)).body.data;
    expect(report.rows).toEqual([expect.objectContaining({ Ticket: ticket.number, Status: 'REOPENED', 'Reopen cycles': 1 })]);
    const age = (dashboard.items as Metric[]).find(row => row.key === 'support.ticket-age');
    const agePoint = age?.metric.points.find(point => point.value === 1);
    expect(agePoint?.drillDown).toBeDefined();
    const ageQuery = new URL(agePoint!.drillDown!, 'http://crm.test').searchParams;
    expect(ageQuery.get('report')).toBe('support-age');
    ageQuery.delete('report');
    const details = (await f.api().get('/api/insights/reports/support-age').query(Object.fromEntries(ageQuery)).expect(200)).body.data;
    expect(details.total).toBe(agePoint!.value);
    expect(details.rows).toEqual([expect.objectContaining({ Ticket: ticket.number })]);
    expect(JSON.stringify({ dashboard, report, details })).not.toContain(privateNote);
    const csv = await f.api().get('/api/insights/reports/support/export/csv').query(reportQuery).expect(200);
    expect(csv.text).not.toContain(privateNote);
    await f.grant(f.manager.id, 'clients.view', 'ALL', 'DENY');
    const restricted = (await f.api().get('/api/insights/dashboard/support').expect(200)).body.data;
    const options = (await f.api().get('/api/insights/reports/support/filters/client').expect(200)).body.data;
    const hiddenReport = (await f.api().get('/api/insights/reports/support').expect(200)).body.data;
    const hiddenExport = await f.api().get('/api/insights/reports/support/export/csv').expect(200);
    expect(options).toEqual([]);
    expect(JSON.stringify({ restricted, hiddenReport })).not.toContain(f.client.id);
    expect(hiddenReport.rows).not.toEqual(expect.arrayContaining([expect.objectContaining({ Ticket: ticket.number })]));
    expect(hiddenExport.text).not.toContain(ticket.number);
    await f.api().get('/api/insights/reports/support-age').query(Object.fromEntries(ageQuery)).expect(400);
    await f.api().get('/api/insights/reports/support').query(reportQuery).expect(400);
    await f.api().get('/api/insights/reports/support/export/csv').query(reportQuery).expect(400);
    await f.grant(f.manager.id, supportPermissions.reports, 'ALL', 'DENY');
    await f.api().get('/api/insights/dashboard/support').query(reportQuery).expect(403);
    await f.api().get('/api/insights/reports/support/export/csv').query(reportQuery).expect(403);
  } finally {
    await f.app.close();
  }
});
