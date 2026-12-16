import { randomUUID } from 'node:crypto';
import { createPhase83Fixture } from './phase83-fixture';

jest.setTimeout(120000);
const root = '/api/insights';

it('keeps confirmation-owner attribution separate from current Deal ownership and visibility', async () => {
  expect(process.env.DB_NAME).toMatch(/^slash_legacy_test_phase16_restore_[a-f0-9]{12}$/);
  const f = await createPhase83Fixture();
  try {
    const nonce = randomUUID().slice(0, 12);
    for (const permission of ['deals.view', 'clients.view', 'insights.reports', 'insights.export'])
      await f.grant(f.manager.id, permission);
    const client = await f.prisma.client.create({ data: { code: 'P3C' + nonce, displayName: 'P3 Sales client ' + nonce,
      type: 'COMPANY', departmentId: f.valid.departmentId, createdById: f.manager.id } });
    const offering = await f.prisma.serviceOffering.create({ data: { code: 'P3O' + nonce, title: 'P3 Service ' + nonce,
      type: 'DEVELOPMENT', categoryId: f.valid.categoryId, departmentId: f.valid.departmentId, createdById: f.manager.id } });
    const confirmedAt = new Date('2026-08-16T10:00:00Z');
    const snapshot = { currency: 'INR', customerPayable: '2950.00', catalog: { offering: { title: offering.title } } };
    const deal = await f.prisma.deal.create({ data: {
      code: 'P3D' + nonce, title: 'P3 confirmed reassigned deal', clientId: client.id, departmentId: f.other.id,
      assignedToId: f.scoped.id, createdById: f.stranger.id, serviceCategoryId: f.valid.categoryId, serviceOfferingId: offering.id,
      status: 'CONFIRMED', pricingKind: 'FIXED', currency: 'INR', baseAmount: 2500, registrationFee: 0, discountAmount: 0,
      taxTreatment: 'EXCLUSIVE', taxRate: 18, taxAmount: 450, customerPayable: 2950,
      catalogSnapshot: snapshot.catalog, confirmationSnapshot: snapshot, confirmedAt,
    } });
    await f.prisma.auditLog.create({ data: { module: 'deals', entityType: 'DEAL', entityId: deal.id, action: 'STATUS_CHANGE',
      actorUserId: f.manager.id, createdAt: confirmedAt,
      newValues: { status: 'CONFIRMED', assignedToId: f.manager.id, departmentId: f.valid.departmentId } } });
    const period = { period: 'custom', from: '2026-08-16', to: '2026-08-16', offering: offering.id };
    const api = f.api();
    const metrics = async (filters: object = {}) =>
      (await api.get(root + '/dashboard/sales').query({ ...period, ...filters }).expect(200)).body.data.items;
    const select = (items: { key: string; metric?: { points: { value: string | number }[] }; drillDown?: string }[], name: string) =>
      items.find(item => item.key === 'sales.' + name)!;
    const historical = select(await metrics({ employee: f.manager.id, department: f.valid.departmentId }), 'employee-sales-performance');
    expect(historical.metric?.points.some(point => point.value === '2950.00')).toBe(true);
    expect(select(await metrics({ employee: f.scoped.id, department: f.other.id }), 'employee-sales-performance').metric?.points)
      .toEqual([]);
    const url = new URL(historical.drillDown ?? '', 'http://crm.test');
    const params = Object.fromEntries(url.searchParams);
    delete params.report;
    const report = await api.get(root + '/reports/deals').query(params).expect(200);
    expect(report.body.data.rows).toEqual([expect.objectContaining({ Deal: deal.code, 'Customer payable': '2950.00' })]);
    await f.prisma.deal.update({ where: { id: deal.id }, data: { status: 'CANCELLED', cancelledAt: confirmedAt,
      cancellationReason: 'Isolated subsequent cancellation' } });
    const after = await metrics();
    expect(select(after, 'deal-value').metric?.points).toEqual([{ label: 'Confirmed deals', value: 0 }]);
    const staff = select(after, 'employee-sales-performance');
    const points = staff.metric?.points as { value: string | number; label: string; drillDown?: string }[];
    expect(points.some(point => point.label.startsWith('Current confirmed value'))).toBe(false);
    for (const label of ['Historical gross confirmations', 'Subsequently cancelled confirmations']) {
      const point = points.find(row => row.label.startsWith(label))!;
      expect(point.value).toBe('2950.00');
      const query = new URL(point.drillDown!, 'http://crm.test').searchParams;
      query.delete('report');
      const filters = Object.fromEntries(query);
      const matching = (await api.get(root + '/reports/deals').query(filters).expect(200)).body.data;
      expect(matching.rows).toEqual([expect.objectContaining({ Deal: deal.code, Status: 'CANCELLED', 'Customer payable': point.value })]);
      expect(matching.summary).toEqual([{ label, unit: 'INR', value: point.value }]);
      const csv = await api.get(root + '/reports/deals/export/csv').query(filters).expect(200);
      expect(csv.text).toContain('"' + label + '","2950.00","INR"');
    }
    await f.grant(f.manager.id, 'deals.view', 'ASSIGNED');
    await api.get(root + '/dashboard/sales').query({ ...period, employee: f.manager.id }).expect(400);
    await api.get(root + '/reports/deals').query(params).expect(400);
  } finally {
    await f.app.close();
  }
});

it('matches current employee Lead conversion points to scoped cohort contributors', async () => {
  expect(process.env.DB_NAME).toMatch(/^slash_legacy_test_phase16_restore_[a-f0-9]{12}$/);
  const f = await createPhase83Fixture();
  try {
    for (const permission of ['deals.view', 'leads.view', 'insights.reports'])
      await f.grant(f.manager.id, permission);
    const nonce = randomUUID().replaceAll('-', '').slice(0, 12);
    const phone = String(BigInt('0x' + nonce)).slice(-8).padStart(8, '0');
    const leadDate = new Date('2026-08-19T00:00:00Z');
    const departmentId = f.valid.departmentId;
    await f.prisma.lead.createMany({ data: [false, true].map((converted, i) => ({
      leadCode: 'P3C' + nonce + i, leadName: 'Current staff Lead cohort', phone: '9' + phone + i,
      normalizedPhone: '9' + phone + i, leadDate, departmentId, assignedToId: f.manager.id, createdById: f.manager.id,
      convertedAt: converted ? leadDate : null,
    })) });
    const api = f.api();
    const period = { period: 'custom', from: '2026-08-19', to: '2026-08-19', department: departmentId };
    const result = (await api.get(root + '/dashboard/sales').query(period).expect(200)).body.data.items;
    const staff = result.find((row: { key: string }) => row.key === 'sales.employee-sales-performance');
    const point = staff.metric.points.find((row: { label: string }) => row.label.endsWith('/ Converted leads'));
    expect(point.value).toBe(1);
    const options = new URL(point.drillDown, 'http://crm.test').searchParams;
    expect(options.get('report')).toBe('sales-staff-leads');
    options.delete('report');
    const query = Object.fromEntries(options);
    const report = (await api.get(root + '/reports/sales-staff-leads').query(query).expect(200)).body.data;
    expect(report.total).toBe(point.value);
    expect(report.rows).toEqual([expect.objectContaining({ Lead: 'P3C' + nonce + '1' })]);
    expect(report.summary).toContainEqual({ label: 'Lead conversion (%)', value: '50.00' });
    await f.grant(f.manager.id, 'leads.view', 'ALL', 'DENY');
    await api.get(root + '/reports/sales-staff-leads').query(query).expect(403);
  } finally {
    await f.app.close();
  }
});
