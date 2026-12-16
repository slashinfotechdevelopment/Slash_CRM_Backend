import { randomUUID } from 'node:crypto';
import { billing, billingFixture, docs } from './phase12-fixture';

describe('Phase 12 Decimal finance and legacy source evidence', () => {
  let f: Awaited<ReturnType<typeof billingFixture>>;
  beforeAll(async () => { f = await billingFixture(); }, 65000);
  afterAll(async () => { await f?.app.close(); });

  it('preserves exact legacy agreed totals and requires tax evidence to match the frozen agreement', async () => {
    const deal = await f.addDeal(f.quoteClient.id, f.course.id, { offeringPlanId: f.coursePlan.id });
    await f.api().post('/api/deals/' + deal.id + '/confirm').expect(200);
    const observed = await f.prisma.deal.findUniqueOrThrow({ where: { id: deal.id } });
    const evidence = { place: '29', mode: 'EXCLUSIVE', sacHsn: '999293', code: f.tax.id, reference: 'Approved historical GST treatment' };
    const wrong = await f.taxCode('12', '6');
    await f.api().post(billing + 'agreements').send({ source: 'DEAL', id: deal.id, taxEvidence: { ...evidence, code: wrong.id } }).expect(409);
    const agreement = (await f.api().post(billing + 'agreements').send({ source: 'DEAL', id: deal.id, taxEvidence: evidence }).expect(201)).body.data;
    expect(agreement.lines[0].snapshot.total).toBe(observed.customerPayable.toFixed(2));
    expect(agreement.lines[0].snapshot.tax).toBe(observed.taxAmount.toFixed(2));
    await f.api().post(docs.slice(0, -1)).send(f.input(agreement.lines[0].id, observed.customerPayable.toFixed(2))).expect(201);
  }, 55000);

  it('reconciles item and overall discounts, split GST and explicit rupee rounding', async () => {
    const existing = (await f.api().get(billing + 'approvals/policy').expect(200)).body.data;
    await f.api().put(billing + 'approvals/policy').send({ ...existing, rounding: 'RUPEE' }).expect(200);
    const registration = (await f.api().post(billing + 'agreements/direct').send({
      key: randomUUID(), clientId: f.quoteClient.id, currency: 'INR', place: '29', kind: 'INVOICE',
      commercialReference: 'Pricing reconciliation ' + randomUUID(), terms: 'Approved direct service',
      overallDiscount: { type: 'FIXED', value: '10.00' },
      lines: [{ description: 'Direct taxable service', unit: 'service', quantity: '1', rate: '100.01',
        sacHsn: '998314', taxCodeId: f.tax.id, taxMode: 'EXCLUSIVE', discount: { type: 'FIXED', value: '0.01' } }],
    }).expect(201)).body.data;
    const line = registration.lines[0];
    const draft = (await f.api().post(docs.slice(0, -1)).send(f.input(line.id, '106.20')).expect(201)).body.data;
    expect(draft.financial).toMatchObject({ net: '90.00', tax: '16.20', itemDiscount: '0.01',
      overallDiscount: '10.00', totalBeforeRounding: '106.20', total: '106.00', rounding: '-0.20',
      lines: [{ gst: [{ kind: 'CGST', amount: '8.10' }, { kind: 'SGST', amount: '8.10' }] }],
    });
    const approved = await f.approve(draft);
    const issued = (await f.action(draft.id, 'issue', approved.version).expect(200)).body.data;
    expect(issued.financialHash).toBe(draft.financialHash);
    expect(issued.financial.total).toBe('106.00');
  }, 60000);
});
