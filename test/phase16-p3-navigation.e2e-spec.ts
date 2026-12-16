import { JwtService } from '@nestjs/jwt';
import { createFixtureSession } from './e2e/session-fixtures';
import { createPhase83Fixture } from './phase83-fixture';

jest.setTimeout(180000);
const root = '/api/insights';
const period = { period: 'custom', from: '2026-02-10', to: '2026-02-10' };
type DashboardItem = { key: string; error?: string; drillDown?: string; metric?: { points: { drillDown?: string }[] } };

it.each([
  { name: 'personal, management, sales and development', sections: ['my-work', 'management', 'sales', 'development'] },
  { name: 'training, HR, finance, support and notifications', sections: ['training', 'hr', 'finance', 'support', 'notifications'] },
])('opens emitted links for $name under the same scoped query', async ({ sections }) => {
  expect(process.env.DB_NAME).toMatch(/^slash_legacy_test_phase16_restore_[a-f0-9]{12}$/);
  const f = await createPhase83Fixture();
  try {
    const admin = await f.prisma.user.findFirstOrThrow({ where: { userType: { code: 'SUPER_ADMIN' },
      status: 'ACTIVE', deletedAt: null } });
    const session = await createFixtureSession(f.prisma, f.app.get(JwtService), {
      sub: admin.id, email: admin.email, userType: 'SUPER_ADMIN',
    });
    const api = f.api(session.token);
    const layout = (await api.get(root).expect(200)).body.data;
    expect(layout.sections).toHaveLength(9);
    const errors: { widget: string; status: number; message?: string }[] = [];
    const counts: Record<string, { widgetLinks: number; pointLinks: number }> = {};
    for (const section of layout.sections as { key: string }[]) {
      if (!sections.includes(section.key)) continue;
      const dashboard = (await api.get(root + '/dashboard/' + section.key).query(period).expect(200)).body.data;
      const tally = { widgetLinks: 0, pointLinks: 0 };
      const targets: { widget: string; url: string }[] = [];
      for (const item of dashboard.items as DashboardItem[]) {
        if (item.error) errors.push({ widget: item.key, status: 0, message: item.error });
        if (item.drillDown) { tally.widgetLinks++; targets.push({ widget: item.key, url: item.drillDown }); }
        const link = item.metric?.points.find(point => point.drillDown)?.drillDown;
        if (link) { tally.pointLinks++; targets.push({ widget: item.key, url: link }); }
      }
      for (const { widget, url } of targets) {
        const query = new URL(url, 'http://crm.test').searchParams;
        const report = query.get('report');
        query.delete('report');
        const response = await api.get(root + '/reports/' + report).query(Object.fromEntries(query));
        if (response.status !== 200) errors.push({ widget, status: response.status,
          message: typeof response.body.message === 'string' ? response.body.message : undefined });
      }
      counts[section.key] = tally;
    }
    console.log('P3_NAVIGATION', JSON.stringify(counts));
    expect(errors).toEqual([]);
  } finally {
    await f.app.close();
  }
});

it('pages and searches scoped lookup options while resolving a selected record outside the search', async () => {
  expect(process.env.DB_NAME).toMatch(/^slash_legacy_test_phase16_restore_[a-f0-9]{12}$/);
  const f = await createPhase83Fixture();
  try {
    for (const permission of ['clients.view', 'insights.reports', 'insights.manage']) await f.grant(f.manager.id, permission);
    const nonce = f.manager.id.slice(-10);
    await f.prisma.client.createMany({ data: Array.from({ length: 82 }, (_, index) => ({
      code: 'P3L' + nonce + index, displayName: 'P3 lookup ' + nonce + ' ' + String(index).padStart(3, '0'),
      type: 'COMPANY', departmentId: f.valid.departmentId, createdById: f.manager.id,
    })) });
    const api = f.api();
    const end = await f.prisma.client.findFirstOrThrow({ where: { code: 'P3L' + nonce + 81 } });
    const endpoint = root + '/reports/clients/filters/client';
    const first = (await api.get(endpoint).query({ search: nonce }).expect(200)).body.data;
    const second = (await api.get(endpoint).query({ search: nonce, page: 2 }).expect(200)).body.data;
    expect(first).toHaveLength(80);
    expect(second).toHaveLength(2);
    expect(second).toContainEqual({ id: end.id, name: end.displayName });
    const selected = (await api.get(endpoint).query({ search: '000', selected: end.id }).expect(200)).body.data;
    expect(selected).toContainEqual({ id: end.id, name: end.displayName });
    const employees = (await api.get(root + '/layouts/targets/EMPLOYEE')
      .query({ search: 'Does not match', selected: f.scoped.id }).expect(200)).body.data;
    expect(employees).toContainEqual(expect.objectContaining({ id: f.scoped.id }));
    await f.grant(f.manager.id, 'clients.view', 'ALL', 'DENY');
    await api.get(endpoint).query({ selected: end.id }).expect(403);
  } finally {
    await f.app.close();
  }
});
