import { executionFixture, projects } from './execution-fixture';

jest.setTimeout(120000);

it('matches portfolio milestone progress and its point detail to authoritative weighted Project progress', async () => {
  expect(process.env.DB_NAME).toMatch(/^slash_legacy_test_phase16_restore_[a-f0-9]{12}$/);
  const f = await executionFixture();
  try {
    await f.grant(f.manager.id, 'insights.reports');
    const project = await f.project({ progressMethod: 'MILESTONES' });
    const api = f.api();
    for (const [name, weight, progress] of [['Completed small milestone', 20, 100], ['Open large milestone', 80, 0]] as const) {
      await f.prisma.projectMilestone.create({ data: { projectId: project.id, name, weight, progress,
        status: progress ? 'COMPLETED' : 'PLANNED' } });
    }
    const detail = (await api.get(projects + '/' + project.id).expect(200)).body.data;
    expect(detail.progress).toBe(20);
    const dashboard = (await api.get('/api/insights/dashboard/development')
      .query({ client: f.quoteClient.id }).expect(200)).body.data;
    const widget = dashboard.items.find((row: { key: string }) => row.key === 'development.project-progress');
    const point = widget.metric.points.find((row: { label: string }) => row.label === 'Average milestone progress (%)');
    expect(point.value).toBe(detail.progress);
    const options = new URL(point.drillDown, 'http://crm.test').searchParams;
    expect(options.get('report')).toBe('project-records');
    options.delete('report');
    const contributors = (await api.get('/api/insights/reports/project-records').query(Object.fromEntries(options)).expect(200)).body.data;
    expect(contributors.total).toBe(1);
    expect(contributors.rows).toEqual([expect.objectContaining({ Method: 'MILESTONES', Progress: detail.progress })]);
  } finally {
    await f.app.close();
  }
});
