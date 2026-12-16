import { randomUUID } from 'node:crypto';
import { createPhase83Fixture } from './phase83-fixture';
import { executionFixture } from './execution-fixture';

jest.setTimeout(150000);
const base = '/api/insights';
const guarded = () => expect(process.env.DB_NAME).toMatch(/^slash_legacy_test_phase16_restore_[a-f0-9]{12}$/);
type Point = { label: string; value: string | number | null; drillDown?: string };
const point = (data: { items: { key: string; metric: { points: Point[]; note?: string } }[] },
  widget: string, label: string) => data.items.find(item => item.key === widget)?.metric.points.find(row => row.label === label);
const related = (point: Point) => {
  const params = new URL(point.drillDown!, 'http://crm.test').searchParams;
  const report = params.get('report');
  params.delete('report');
  return { path: base + '/reports/' + report, query: Object.fromEntries(params) };
};

it('keeps recorded attendance fixed and discloses policy-dependent punctuality in dashboards, reports and CSV', async () => {
  guarded();
  const f = await createPhase83Fixture();
  try {
    for (const code of ['attendance.view', 'work_logs.view', 'insights.reports', 'insights.export']) await f.grant(f.manager.id, code);
    const shift = await f.prisma.shiftDefinition.create({ data: {
      code: 'P5S-' + randomUUID().slice(0, 6), name: 'P5 Shift', startTime: '09:00', endTime: '18:00',
      gracePeriodMinutes: 15, breakPolicySnapshot: '{}',
    } });
    const now = new Date();
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    const historical = '2026-07-15';
    for (const day of [today, historical]) {
      const start = new Date(day + 'T03:30:00Z');
      const record = await f.prisma.attendanceRecord.create({ data: {
        userId: f.manager.id, shiftDefinitionId: shift.id, attendanceDate: new Date(day + 'T00:00:00Z'),
        status: 'PRESENT', shiftStartTimeSnapshot: start, shiftEndTimeSnapshot: new Date(day + 'T12:30:00Z'),
        halfDayThresholdSecondsSnapshot: 14400, fullDayThresholdSecondsSnapshot: 28800,
        overtimeThresholdSecondsSnapshot: 32400, breakPolicySnapshot: '{}', netWorkingDurationSeconds: 28800,
      } });
      const late = new Date(+start + 20 * 60000);
      await f.prisma.attendanceSession.create({ data: { attendanceRecordId: record.id, userId: f.manager.id,
        rawCheckInAt: late, checkInAt: late, checkOutAt: new Date(day + 'T12:30:00Z'), status: 'COMPLETED' } });
    }
    const api = f.api();
    const hr = async () => (await api.get(base + '/dashboard/hr').query({ employee: f.manager.id }).expect(200)).body.data;
    const hrPoint = point(await hr(), 'hr.present-absent-and-late', 'Late under current shift policy')!;
    expect(hrPoint.value).toBe(1);
    const late = related(hrPoint);
    const details = (await api.get(late.path).query(late.query).expect(200)).body.data;
    expect(details.total).toBe(hrPoint.value);
    expect(details.rows[0]['Recorded attendance']).toBe('PRESENT');
    expect((await api.get(late.path + '/export/csv').query(late.query).expect(200)).text).toContain('Historical grace is unavailable.');
    const date = { period: 'custom', from: historical, to: historical };
    const me = async () => (await api.get(base + '/dashboard/my-work').query(date).expect(200)).body.data;
    const label = 'On-time check-ins under current shift policy';
    expect(point(await me(), 'my-work.my-performance', label)?.value).toBe(0);
    await f.prisma.shiftDefinition.update({ where: { id: shift.id }, data: { gracePeriodMinutes: 30 } });
    expect(point(await hr(), 'hr.present-absent-and-late', 'Late under current shift policy')?.value).toBe(0);
    expect(point(await hr(), 'hr.present-absent-and-late', 'PRESENT')?.value).toBe(1);
    const personal = point(await me(), 'my-work.my-performance', label)!;
    expect(personal.value).toBe(1);
    const report = related(personal);
    const result = (await api.get(report.path).query(report.query).expect(200)).body.data;
    expect(result.total).toBe(personal.value);
    expect(result.rows[0].Status).toBe('On time under current shift policy');
    expect((await api.get(report.path + '/export/csv').query(report.query).expect(200)).text).toContain('Historical grace is unavailable.');
  } finally {
    await f.app.close();
  }
});

it('reports complete and incomplete authorized Projects and preserves unavailable portfolio margin', async () => {
  guarded();
  const f = await executionFixture();
  try {
    for (const code of ['insights.reports', 'insights.export']) await f.grant(f.manager.id, code);
    const complete = await f.project();
    const incomplete = await f.project();
    const task = await f.task({ projectId: incomplete.id, title: 'Uncosted work', workType: 'DEVELOPMENT', assigneeId: f.manager.id });
    await f.prisma.workLog.create({ data: { employeeId: f.manager.id, departmentId: f.departmentId,
      projectId: incomplete.id, taskId: task.id, workType: 'DEVELOPMENT', description: 'Costs unavailable',
      workDate: new Date('2026-10-31T00:00:00Z'), recordedSeconds: 3600, status: 'APPROVED' } });
    const api = f.api();
    const data = (await api.get(base + '/dashboard/development').query({ client: f.quoteClient.id }).expect(200)).body.data;
    const widget = 'development.project-profitability';
    expect(point(data, widget, 'Recorded project margin')?.value).toBeNull();
    for (const [label, project] of [['Projects with complete recorded costing', complete], ['Projects with incomplete recorded costing', incomplete]]) {
      const coverage = point(data, widget, label)!;
      expect(coverage.value).toBe(1);
      const drill = related(coverage);
      const result = (await api.get(drill.path).query(drill.query).expect(200)).body.data;
      expect(result.total).toBe(coverage.value);
      expect(result.rows[0].Project).toBe(project.number ?? project.draftReference);
      const csv = await api.get(drill.path + '/export/csv').query(drill.query).expect(200);
      expect(csv.text).toContain(result.rows[0].Project);
    }
  } finally {
    await f.app.close();
  }
});
