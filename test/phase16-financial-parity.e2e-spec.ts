import { randomUUID } from 'node:crypto';
import { previewDay } from '../src/modules/settings/documents/services/document-numbering.service';
import { allPaymentPermissions, opsBase, payBase, paymentFixture } from './phase13-fixture';

jest.setTimeout(120000);

it('matches issued billing, collections, aging and statements to the existing Finance reports', async () => {
  expect(process.env.DB_NAME).toMatch(/^slash_legacy_test_phase16_restore_[a-f0-9]{12}$/);
  const f = await paymentFixture();
  try {
    for (const person of [f.manager, f.scoped, f.admin]) {
      for (const permission of allPaymentPermissions) await f.grant(person.id, permission);
    }
    for (const permission of ['insights.reports', 'insights.export', 'billing.export']) await f.grant(f.manager.id, permission);
    const manager = f.api(f.manager.token);
    const reviewer = f.api(f.scoped.token);
    const approver = f.api(f.admin.token);
    const day = previewDay(undefined);
    const { acceptance } = await f.acceptedLarge();
    const agreement = (await f.register('QUOTATION', acceptance.id).expect(201)).body.data;
    const invoice = await f.issueInvoiceForAgreement(agreement.lines[0].id, '1000.00');
    const draft = (await manager.post(payBase, {
      idempotencyKey: randomUUID(), clientId: f.client.id, kind: 'INVOICE_PAYMENT', amount: '400.00',
      paymentMethodId: f.cashMethod.id, effectiveDate: day,
    }).expect(201)).body.data;
    const action = (step: string) => payBase + draft.id + '/actions/' + step;
    const paymentReport = '/api/insights/reports/payments';
    const paymentPeriod = { client: f.client.id, period: 'custom', from: day, to: day };
    const draftReport = (await manager.get(paymentReport).query({ ...paymentPeriod, status: 'DRAFT' }).expect(200)).body.data;
    expect(draftReport.rows).toEqual([expect.objectContaining({ Status: 'DRAFT', 'Recorded amount': '400.00' })]);
    const submitted = (await manager.post(action('submit'), { version: draft.version }).expect(200)).body.data;
    const pendingReport = (await manager.get(paymentReport).query({ ...paymentPeriod, status: 'PENDING_VERIFICATION' }).expect(200)).body.data;
    expect(pendingReport.rows).toEqual([expect.objectContaining({ Status: 'PENDING_VERIFICATION', 'Recorded amount': '400.00' })]);
    const verified = (await reviewer.post(action('verify'), { version: submitted.version }).expect(200)).body.data;
    const approved = (await approver.post(action('approve'), { version: verified.version }).expect(200)).body.data;
    await manager.post(action('confirm'), { version: approved.version, autoAllocate: true }).expect(200);
    const scope = { from: day, to: day, clientId: f.client.id };
    const insights = { period: 'custom', from: day, to: day, client: f.client.id };
    const billing = (await manager.get('/api/billing/reports/register').query(scope).expect(200)).body.data;
    const collections = (await manager.get(opsBase + 'reports/collections').query(scope).expect(200)).body.data;
    const outstanding = (await manager.get(opsBase + 'reports/outstanding').query({ clientId: f.client.id, asOfDate: day })
      .expect(200)).body.data;
    const statement = (await manager.get(opsBase + 'reports/statement/' + f.client.id).query({ from: day, to: day })
      .expect(200)).body.data;
    const dashboard = (await manager.get('/api/insights/dashboard/finance').query(insights).expect(200)).body.data;
    const metric = (key: string, label: string) => {
      const result = dashboard.items.find((item: { key: string }) => item.key === key);
      expect(result?.error).toBeUndefined();
      return result?.metric.points.find((point: { label: string }) => point.label === label)?.value;
    };
    expect(metric('finance.issued-invoices-and-net-invoiced', 'Net invoiced')).toBe(billing.net);
    expect(metric('finance.verified-and-approved-collections', 'Gross collected')).toBe(collections.summary.grossCollected);
    expect(metric('finance.outstanding-balances', 'Outstanding')).toBe(outstanding.totals.outstanding);
    expect(metric('finance.client-statements-and-balances', 'Closing net receivable')).toBe(statement.closingNetReceivable);
    const report = (await manager.get('/api/insights/reports/billing').query(insights).expect(200)).body.data;
    expect(report.total).toBe(billing.items.length);
    expect(report.rows).toEqual(expect.arrayContaining([expect.objectContaining({ Document: invoice.number })]));
    const csv = await manager.get('/api/insights/reports/billing/export/csv').query(insights).expect(200);
    expect(csv.text).toContain(invoice.number);
    expect(csv.text).toContain('Matching records');
    await f.grant(f.manager.id, 'billing.reports', 'ALL', 'DENY');
    await manager.get('/api/insights/reports/billing').query(insights).expect(403);
    await manager.get('/api/insights/reports/billing/export/csv').query(insights).expect(403);
  } finally {
    await f.close();
  }
});
