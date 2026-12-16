import { JwtService } from '@nestjs/jwt';
import { createFixtureSession } from './e2e/session-fixtures';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createPhase83Fixture } from './phase83-fixture';

const root = '/api/insights';
const window = { period: 'custom', from: '2026-01-01', to: '2026-01-31' };
const leadWidget = 'sales.lead-overview';
const attendanceWidget = 'my-work.attendance';
jest.setTimeout(120000);

describe('Phase 16 scoped dashboard and reports', () => {
  let f: Awaited<ReturnType<typeof createPhase83Fixture>>;
  let roleId: string;
  let leadCodes: string[];
  let scoped: ReturnType<Awaited<ReturnType<typeof createPhase83Fixture>>['api']>;

  beforeAll(async () => {
    expect(process.env.DB_NAME).toMatch(/^slash_legacy_test_phase16_(fresh|restore)_[a-f0-9]{12}$/);
    f = await createPhase83Fixture();
    scoped = f.api(f.scoped.token);
    const nonce = randomUUID().replaceAll('-', '').slice(0, 9);
    const role = await f.prisma.role.create({ data: { code: 'PHASE16' + nonce, name: 'Phase 16 QA role' } });
    roleId = role.id;
    await f.prisma.userRole.create({ data: { userId: f.scoped.id, roleId } });
    for (const code of ['insights.manage', 'leads.view', 'insights.reports', 'insights.export', 'clients.view'])
      await f.grant(f.manager.id, code);
    for (const code of ['insights.reports', 'insights.export']) await f.grant(f.scoped.id, code);
    const lead = await f.prisma.permission.findUniqueOrThrow({ where: { code: 'leads.view' } });
    await f.prisma.rolePermission.create({ data: { roleId, permissionId: lead.id, dataScope: 'OWN' } });
    leadCodes = [0, 1, 2, 3].map(value => 'P16' + nonce + value);
    const current = new Date('2026-01-12T00:00:00Z');
    const data = [
      { createdById: f.scoped.id, departmentId: f.other.id, convertedAt: current },
      { createdById: f.manager.id, assignedToId: f.scoped.id, departmentId: f.other.id },
      { createdById: f.manager.id, departmentId: f.valid.departmentId },
      { createdById: f.manager.id, assignedToId: f.stranger.id, departmentId: f.other.id },
    ];
    for (const [index, values] of data.entries()) {
      const phone = '91' + String(parseInt(nonce.slice(0, 7), 16) + index).padStart(8, '0');
      await f.prisma.lead.create({ data: { ...values, leadCode: leadCodes[index], leadName: 'Fixture ' + index,
        leadDate: current, phone, normalizedPhone: phone } });
    }
    await f.prisma.client.create({ data: { code: 'DASHCLIENT' + nonce, displayName: '=SUM(2,2)',
      type: 'INDIVIDUAL', departmentId: f.valid.departmentId, createdById: f.manager.id,
      createdAt: new Date('2026-01-10T00:00:00Z') } });
  });
  afterAll(async () => { await f?.app.close(); });

  it('tests authenticated workspace, source scopes, period counts, and scoped details', async () => {
    await request(f.app.getHttpServer()).get(root).expect(401);
    await f.api(f.stranger.token).get(root + '/dashboard/sales').expect(403);
    const own = await scoped.get(root + '/reports/sales').query(window).expect(200);
    expect(own.body.data.rows.map((row: { Lead: string }) => row.Lead).filter((code: string) => leadCodes.includes(code)))
      .toEqual(expect.arrayContaining([leadCodes[0], leadCodes[1]]));
    expect(own.body.data.rows.map((row: { Lead: string }) => row.Lead)).not.toContain(leadCodes[2]);
    for (const [scope, expected] of [['ASSIGNED', 2], ['DEPARTMENT', 3], ['ALL', 4]] as const) {
      await f.grant(f.scoped.id, 'leads.view', scope);
      const rows = (await scoped.get(root + '/reports/sales').query(window).expect(200)).body.data;
      const matching = rows.rows.filter((row: { Lead: string }) => leadCodes.includes(row.Lead));
      expect(matching).toHaveLength(expected);
      const dashboard = (await scoped.get(root + '/dashboard/sales').query(window).expect(200)).body.data;
      expect(dashboard.items.find((item: { key: string }) => item.key === leadWidget)?.metric.points[0].value).toEqual(rows.total);
      const drillDown = dashboard.items.find((item: { key: string }) => item.key === leadWidget)?.drillDown;
      const drill = new URL(drillDown, 'http://crm.test');
      expect(drill.searchParams.get('from')).toBe(window.from);
      expect(drill.searchParams.get('to')).toBe(window.to);
      const detail = await scoped.get(root + '/reports/sales').query(Object.fromEntries([...drill.searchParams]
        .filter(([key]) => key !== 'report'))).expect(200);
      expect(detail.body.data.total).toBe(rows.total);
      const conversion = dashboard.items.find((item: { key: string }) => item.key === 'sales.lead-conversion');
      expect(conversion.metric.points[0].value).toBe(rows.rows.filter((row: { Converted: string | null }) => row.Converted !== null).length);
      expect(conversion.metric.previous[2].value).toBeNull();
    }
  });

  it('honors priority, employee overrides, saved preferences, repeat saves and resets', async () => {
    const body = (availability: string, priority: number) => ({ active: true, priority, revision: 0, section: 'sales',
      widgets: [{ key: leadWidget, availability }, { key: attendanceWidget, availability: 'mandatory' }] });
    await f.api().put(root + '/layouts/ROLE/' + roleId).send(body('mandatory', 50)).expect(200);
    await f.api().put(root + '/layouts/DEPARTMENT/' + f.valid.departmentId).send(body('disabled', 50)).expect(200);
    await f.api().put(root + '/layouts/DEPARTMENT/' + f.other.id).send(body('optional', 1)).expect(200);
    await f.prisma.userDepartment.create({ data: { userId: f.scoped.id, departmentId: f.other.id } });
    const preview = await f.api().post(root + '/layouts/preview/' + f.scoped.id)
      .send({ targetType: 'EMPLOYEE', targetId: f.scoped.id, layout: body('optional', 0) }).expect(201);
    expect(preview.body.data.widgets).toEqual(expect.arrayContaining([expect.objectContaining({ key: leadWidget })]));
    const first = (await scoped.get(root).expect(200)).body.data;
    expect(first.widgets.map((entry: { key: string }) => entry.key)).not.toContain(leadWidget);
    await f.api().put(root + '/layouts/EMPLOYEE/' + f.scoped.id).send(body('optional', 0)).expect(200);
    const preference = { revision: first.revision, section: null, widgets: [{ key: leadWidget, visible: false }] };
    await scoped.put(root + '/preferences').send({ ...preference, widgets: [{ key: attendanceWidget, visible: false }] }).expect(400);
    await scoped.put(root + '/preferences').send(preference).expect(200);
    await scoped.put(root + '/preferences').send(preference).expect(409);
    const changed = (await scoped.get(root).expect(200)).body.data;
    expect(changed.widgets).toEqual(expect.arrayContaining([expect.objectContaining({ key: leadWidget, visible: false })]));
    await scoped.post(root + '/preferences/reset').send({ revision: changed.revision }).expect(201);
    const restored = (await scoped.get(root).expect(200)).body.data;
    expect(restored.widgets).toEqual(expect.arrayContaining([expect.objectContaining({ key: leadWidget, visible: true })]));
    await scoped.put(root + '/layouts/EMPLOYEE/' + f.scoped.id).send(body('mandatory', 0)).expect(403);
  });

  it('restricts filter labels and exports and applies explicit denies on already signed-in sessions', async () => {
    await f.grant(f.scoped.id, 'leads.view', 'OWN');
    const options = (await scoped.get(root + '/reports/sales/filters/employee').expect(200)).body.data;
    expect(options.map((item: { id: string }) => item.id)).not.toContain(f.stranger.id);
    await scoped.get(root + '/reports/sales').query({ ...window, employee: f.stranger.id }).expect(400);
    const csv = await f.api().get(root + '/reports/clients/export/csv').query(window).expect(200);
    expect(csv.headers['cache-control']).toBe('private, no-store');
    expect(csv.text).toContain("'=SUM(2,2)");
    expect(csv.headers['content-disposition']).toContain('slash-clients.csv');
    await f.api().get(root + '/reports/clients/export/xlsx').query(window).expect(200)
      .expect('Content-Type', /spreadsheetml/);
    await f.api().get(root + '/reports/clients/export/pdf').query(window).expect(200).expect('Content-Type', /pdf/);
    await f.api().get(root + '/reports/clients/export/json').query(window).expect(400);
    await f.grant(f.scoped.id, 'leads.view', 'ALL', 'DENY');
    await scoped.get(root + '/reports/sales').query(window).expect(403);
    await scoped.get(root + '/reports/sales/export/csv').query(window).expect(403);
    await scoped.get(root + '/reports/sales/filters/employee').expect(403);
    const denied = (await scoped.get(root).expect(200)).body.data;
    expect(denied.widgets.map((item: { key: string }) => item.key)).not.toContain(leadWidget);
  });
  it('loads the registered sections for the protected account and honors notification source DENY', async () => {
    const admin = await f.prisma.user.findFirstOrThrow({ where: { userType: { code: 'SUPER_ADMIN' },
      status: 'ACTIVE', deletedAt: null } });
    const session = await createFixtureSession(f.prisma, f.app.get(JwtService), {
      sub: admin.id, email: admin.email, userType: 'SUPER_ADMIN',
    });
    const auth = f.api(session.token);
    const result = await auth.get(root).expect(200);
    expect(result.body.data.sections).toHaveLength(9);
    const failures: string[] = [];
    for (const section of result.body.data.sections as { key: string }[]) {
      const start = performance.now();
      const response = await auth.get(root + '/dashboard/' + section.key).expect(200);
      console.log('Phase 16 section', section.key, response.body.data.items.length, Math.round(performance.now() - start) + ' ms');
      for (const item of response.body.data.items as { key: string; error?: string }[]) {
        if (item.error) failures.push(item.key + ': ' + item.error);
      }
    }
    expect(failures).toEqual([]);
    await f.grant(f.scoped.id, 'notification_center.history');
    const hidden = await f.prisma.lead.findUniqueOrThrow({ where: { leadCode: leadCodes[0] } });
    await f.prisma.notificationEvent.create({ data: {
      id: randomUUID(), kind: 'leads.assigned', module: 'leads', recordId: hidden.id,
      occurredAt: new Date('2026-01-12T06:00:00Z'),
    } });
    const getEventCount = async () => {
      const response = await scoped.get(root + '/dashboard/notifications').query(window).expect(200);
      return response.body.data.items.find((item: { key: string }) => item.key === 'notifications.recorded-events').metric.points[0].value;
    };
    expect(await getEventCount()).toBe(0);
    await f.grant(f.scoped.id, 'leads.view', 'OWN');
    expect(await getEventCount()).toBeGreaterThanOrEqual(1);
  });
});
