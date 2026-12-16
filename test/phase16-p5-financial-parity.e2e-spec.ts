import { randomUUID } from 'node:crypto';
import { digest } from '../src/modules/billing/utils/billing-values.util';
import { paymentFixture, allPaymentPermissions } from './phase13-fixture';
import { trainingFixture, batchRoute, relativeDay } from './phase112-fixture';
import { PaymentReportsService } from '../src/modules/payments/services/payment-reports.service';

jest.setTimeout(180000);
const base = '/api/insights';
const guarded = () => expect(process.env.DB_NAME).toMatch(/^slash_legacy_test_phase16_restore_[a-f0-9]{12}$/);
type Point = { label: string; value: string | number | null; unit?: string };
const points = (data: { items: { key: string; metric: { points: Point[] }; error?: string }[] }, key: string) => {
  const widget = data.items.find(item => item.key === key);
  expect(widget?.error).toBeUndefined();
  return widget!.metric.points;
};

it('uses the same authorized Client and enrollment cohort in Course, Internship and Stipend views', async () => {
  guarded();
  const f = await trainingFixture();
  try {
    for (const permission of ['insights.reports', 'insights.export', 'clients.view']) await f.grant(f.manager.id, permission);
    const client = f.quoteClient.id;
    const second = await f.prisma.client.create({ data: { code: 'P5F' + f.manager.id.slice(-8), displayName: 'Other training sponsor',
      type: 'COMPANY', departmentId: f.departmentId, createdById: f.manager.id } });
    const courses = await f.createBatch();
    await f.enrollParticipant(courses.id);
    await f.enrollParticipant(courses.id, { source: { type: 'DIRECT', clientId: second.id,
      terms: { currency: 'INR', gross: '75', discount: '0', tax: '0', advance: '0', terms: 'Other sponsor' } } });
    const interns = await f.createBatch({ kind: 'INTERNSHIP', offeringId: f.internship.id, planId: f.stipend.id,
      attendanceBasis: 'DAILY' });
    const intern = await f.enrollParticipant(interns.id, { startsOn: relativeDay(-12), endsOn: relativeDay(1),
      source: { type: 'DIRECT', clientId: client, terms: { currency: 'INR', gross: '0', discount: '0', tax: '0',
        advance: '0', terms: 'Sponsor stipend', stipendAmount: '500', stipendFrequency: 'WEEKLY', stipendConditions: 'Review' } } });
    const route = batchRoute(interns.id, 'enrollments/' + intern.placementId);
    await f.api().post(batchRoute(interns.id, 'attendance')).send({ day: relativeDay(-11),
      entries: [{ placementId: intern.placementId, status: 'PRESENT' }] }).expect(201);
    await f.api().post(route + '/stipend-policy').send({ startsOn: relativeDay(-12), eligible: true, minimumAttendance: 80,
      conditions: 'Mentor review complete', reason: 'Isolated stipend eligibility' }).expect(201);
    const stipend = (await f.api().post(route + '/stipends').send({ periodStart: relativeDay(-12) }).expect(201)).body.data;
    const api = f.api();
    const day = relativeDay(0);
    const query = { client, period: 'custom', from: day, to: day };
    const dash = (await api.get(base + '/dashboard/training').query(query).expect(200)).body.data;
    for (const [widget, report] of [['course-financials', 'training-course-fees'],
      ['internship-financials', 'training-internship-fees'], ['stipend-overview', 'training-stipends']]) {
      const result = (await api.get(base + '/reports/' + report).query(query).expect(200)).body.data;
      expect(result.total).toBe(1);
      expect(result.summary).toEqual(points(dash, 'training.' + widget));
      const csv = await api.get(base + '/reports/' + report + '/export/csv').query(query).expect(200);
      for (const point of result.summary as Point[]) expect(csv.text).toContain('"' + point.label + '","' + point.value + '","' + (point.unit ?? '') + '"');
      if (report === 'training-stipends') expect(result.rows[0].Record).toBe(stipend.id);
    }
    await f.grant(f.manager.id, 'clients.view', 'ALL', 'DENY');
    expect((await api.get(base + '/reports/training-course-fees/filters/client').expect(200)).body.data).toEqual([]);
    await api.get(base + '/dashboard/training').query(query).expect(400);
    await api.get(base + '/reports/training-course-fees/export/csv').query(query).expect(400);
  } finally {
    await f.app.close();
  }
});

it('uses organization dates for issued documents while sharing one compatible aging calculation', async () => {
  guarded();
  const f = await paymentFixture();
  const where = { profileId: 1 };
  const settings = await f.prisma.organizationGeneralSettings.findUnique({ where });
  const timezone = (zone: string) => f.prisma.organizationGeneralSettings.upsert({
    where, create: { profileId: 1, timezone: zone }, update: { timezone: zone },
  });
  try {
    for (const code of [...allPaymentPermissions, 'insights.reports', 'insights.export', 'billing.export']) await f.grant(f.manager.id, code);
    const api = f.api(f.manager.token);
    const operationKey = randomUUID(), issuedAt = new Date('2026-11-01T00:30:00Z');
    const financial = { total: '1000.00', tax: '0.00', currency: 'INR', dueOn: '2026-11-01' };
    const invoice = await f.prisma.billingInvoice.create({ data: { operationKey, requestHash: digest(financial),
      clientId: f.client.id, creatorId: f.manager.id, kind: 'INVOICE', status: 'ISSUED', method: 'FULL',
      number: 'P5-TZ-' + operationKey.slice(0, 12), issuedAt, dueOn: issuedAt, financial, financialHash: digest(financial),
    } });
    const query = { client: f.client.id, period: 'custom', from: '2026-10-31', to: '2026-10-31' };
    const billing = '/reports/billing';
    const count = async () => (await api.get(base + billing).query(query).expect(200)).body.data;
    await timezone('Asia/Kolkata');
    expect((await count()).total).toBe(0);
    await timezone('America/New_York');
    const report = await count();
    expect(report.total).toBe(1);
    expect(report.rows[0].Document).toBe(invoice.number);
    const dashboard = (await api.get(base + '/dashboard/finance').query(query).expect(200)).body.data;
    const value = points(dashboard, 'finance.issued-invoices-and-net-invoiced').find(point => point.label === 'Net invoiced');
    expect(report.summary).toContainEqual(value);
    const trends = points(dashboard, 'finance.financial-trends');
    expect(trends).toContainEqual(expect.objectContaining({ label: '2026-10' }));
    const service = 'finance.service-wise-financial-performance';
    const attributed = (await api.get(base + billing).query({ ...query, widget: service }).expect(200)).body.data;
    expect(attributed.rows).toEqual([expect.objectContaining({ Document: invoice.number,
      Issued: '2026-10-31', 'Signed line amount': '1000.00' })]);
    expect(points(dashboard, service)).toContainEqual(expect.objectContaining({ label: 'Offering / Unattributed', value: '1000.00' }));
    const csv = await api.get(base + billing + '/export/csv').query(query).expect(200);
    expect(csv.text).toContain(invoice.number);
    const payments = f.app.get(PaymentReportsService);
    const call = jest.spyOn(payments, 'outstandingAndAging');
    try {
      const management = (await api.get(base + '/dashboard/management').expect(200)).body.data;
      const attention = points(management, 'management.management-attention-and-approvals');
      expect(attention).toContainEqual(expect.objectContaining({ label: 'Overdue invoices', value: expect.any(Number) }));
      expect(call).toHaveBeenCalledTimes(1);
    } finally {
      call.mockRestore();
    }
  } finally {
    if (settings) await timezone(settings.timezone);
    else await f.prisma.organizationGeneralSettings.deleteMany({ where });
    await f.close();
  }
});
