import { quotationFixture, item, quotes } from './quotation-fixture';
import { quotationPermissions as p } from '../src/modules/quotations/constants/quotation-permissions.constants';

describe('quotations against isolated MySQL commercial records', () => {
  let f: Awaited<ReturnType<typeof quotationFixture>>;
  beforeAll(async () => { f = await quotationFixture(); }, 45000);
  afterAll(async () => { await f?.app.close(); });

  it('creates a direct quotation for a Client made through Client Management without creating an account', async () => {
    const users = await f.prisma.user.count();
    const client = await f.client('Direct quote Client');
    const quote = await f.createQuote({ clientId: client.id });
    const read = (await f.get(quote.id).expect(200)).body.data;
    expect(read.quotation.clientId).toBe(client.id);
    expect(read.revision).toMatchObject({ status: 'DRAFT', grandTotal: '100.00' });
    expect(await f.prisma.user.count()).toBe(users);
    expect(await f.prisma.quotationRevision.count({ where: { quotationId: quote.id } })).toBe(1);
  });

  it('copies confirmed Deal terms and leaves Deal commercial and confirmation snapshots unchanged', async () => {
    const deal = await f.addDeal(f.quoteClient.id, f.fixed.id);
    await f.api().post('/api/deals/' + deal.id + '/confirm').send({}).expect(200);
    const previous = await f.prisma.deal.findUniqueOrThrow({ where: { id: deal.id } });
    const quote = (await f.api().post(quotes).send({ dealId: deal.id }).expect(201)).body.data;
    const view = (await f.get(quote.id).expect(200)).body.data;
    expect(view.quotation).toMatchObject({ dealId: deal.id, dealTerms: previous.confirmationSnapshot });
    expect(view.revision.grandTotal).toBe(previous.customerPayable.toFixed(2));
    expect(view.revision.items[0]).toMatchObject({ offeringId: f.fixed.id, rate: previous.baseAmount.toFixed(2).replace(/0$/, '').replace(/\.$/, '') });
    await f.api().patch(quotes + '/' + quote.id).send({ version: 1, subject: 'Different terms', items: [item('new')] }).expect(200);
    expect(await f.prisma.deal.findUniqueOrThrow({ where: { id: deal.id } })).toEqual(previous);
  });

  it('previews multiple Catalog and custom lines, mixed GST, discounts and payment without persisting or numbering', async () => {
    const [regular, lower] = await Promise.all([f.taxCode('18', '9'), f.taxCode('5', '2.5')]);
    const before = await Promise.all([f.prisma.quotation.count(), f.prisma.organizationDocumentNumber.count()]);
    const body = f.draftQuote({ placeState: '29', advance: { mode: 'PERCENT', value: '37' },
      finalPayment: { kind: 'DELIVERY', date: null, termsId: null }, overallDiscount: { type: 'FIXED', value: '20' },
      items: [
        { key: 'catalog', source: 'CATALOG', offeringId: f.fixed.id, description: 'Catalog fixed price', taxMode: 'NONE' },
        item('hourly', { pricing: 'HOURLY', quantity: '2.75', rate: '18.18', taxCodeId: lower.id, taxMode: 'EXCLUSIVE',
          discount: { type: 'PERCENT', value: '5' } }),
        item('duration', { pricing: 'DURATION', duration: '2', quantity: '3', rate: '19.67', taxCodeId: regular.id, taxMode: 'INCLUSIVE' }),
        item('extra', { optional: true, selected: false, rate: '15' }),
      ] });
    const preview = (await f.api().post(quotes + '/preview').send(body).expect(200)).body.data;
    expect(preview.totals.selected.items.map((value: { key: string }) => value.key)).toEqual(['catalog', 'hourly', 'duration']);
    expect(preview.totals.optional.grandTotal).toBe('15.00');
    expect(preview.totals.selected.overallDiscount).toBe('20.00');
    expect(preview.totals.selected.items[1].components.map((row: { kind: string }) => row.kind)).toEqual(['CGST', 'SGST']);
    expect(await Promise.all([f.prisma.quotation.count(), f.prisma.organizationDocumentNumber.count()])).toEqual(before);
    const quote = await f.createQuote(body);
    const persisted = (await f.get(quote.id).expect(200)).body.data.revision;
    expect(persisted.totals).toEqual(preview.totals);
    expect(await f.prisma.quotationItem.count({ where: { revisionId: persisted.id } })).toBe(4);
    const interstate = (await f.api().post(quotes + '/preview').send({ ...body, placeState: '27' }).expect(200)).body.data;
    expect(interstate.totals.selected.items[1].components.map((row: { kind: string }) => row.kind)).toEqual(['IGST']);
  });

  it('keeps free and stipend internship terms separate from customer amounts and rejects a positive rate', async () => {
    const items = [f.free, f.stipend].map((plan, i) => ({ key: 'plan-' + i, source: 'CATALOG',
      offeringId: f.internship.id, planId: plan.id }));
    const quote = await f.createQuote({ items });
    const view = (await f.get(quote.id).expect(200)).body.data;
    expect(view.revision.grandTotal).toBe('0.00');
    expect(view.revision.items[1].catalog.stipendAmount).toBe('1000.25');
    await f.api().post(quotes).send(f.draftQuote({ items: [{ ...items[1], rate: '1' }] })).expect(400);
  });

  it('keeps cost estimates private, associates them to selected options, and returns negative margin correctly', async () => {
    const quote = await f.createQuote({ items: [item('base'), item('option', { optional: true, selected: false })] });
    const route = quotes + '/' + quote.id + '/costs';
    await f.api().put(route).send({ version: 1, entries: [
      { itemKey: 'base', category: 'EMPLOYEE_EFFORT', description: 'Private estimate', quantity: '1.25', unitCost: '100' },
      { itemKey: 'option', category: 'INFRASTRUCTURE', description: 'Optional provision', quantity: '1', unitCost: '30' },
    ] }).expect(200);
    const cost = (await f.api().get(route).expect(200)).body.data;
    expect(cost.entries).toHaveLength(2);
    expect(cost.profitability).toMatchObject({ estimatedCost: '125.00', estimatedGrossProfit: '-25.00', marginPercent: '-25.00' });
    await f.grant(f.scoped.id, p.view, 'DEPARTMENT');
    const normal = (await f.api(f.scoped.token).get(quotes + '/' + quote.id).expect(200)).body.data;
    expect(JSON.stringify(normal)).not.toMatch(/Private estimate|Optional provision|estimatedGrossProfit/);
    await f.api(f.scoped.token).get(route).expect(403);
    await f.grant(f.scoped.id, p.profit, 'DEPARTMENT');
    expect((await f.api(f.scoped.token).get(route).expect(200)).body.data.entries).toBeUndefined();
  });

  it('rejects cross-scope source links, invalid prices and advances, and honors explicit DENY on sensitive capabilities', async () => {
    const outside = await f.api().post('/api/clients').send(f.clientInput('Outside Client', { departmentId: f.other.id })).expect(201);
    await f.grant(f.scoped.id, p.create, 'DEPARTMENT');
    await f.grant(f.scoped.id, 'clients.view', 'DEPARTMENT');
    await f.api(f.scoped.token).post(quotes).send(f.draftQuote({ clientId: outside.body.data.id })).expect(404);
    await f.api().post(quotes).send(f.draftQuote({ items: [item('bill', { source: 'FREE', rate: '1' })] })).expect(400);
    await f.api().post(quotes).send(f.draftQuote({ items: [item('bill', { pricing: 'QUANTITY', quantity: '0' })] })).expect(400);
    await f.api().post(quotes).send(f.draftQuote({ advance: { mode: 'FIXED', value: '101' } })).expect(400);
    await f.api().post(quotes).send(f.draftQuote({ finalPayment: { kind: 'DATE', date: '2020-01-01' } })).expect(400);
    await f.grant(f.scoped.id, 'catalog.select', 'DEPARTMENT');
    await f.grant(f.scoped.id, p.terms);
    await f.grant(f.scoped.id, p.rate, 'ALL', 'DENY');
    await f.api(f.scoped.token).post(quotes).send(f.draftQuote({ items: [
      { key: 'catalog', source: 'CATALOG', offeringId: f.fixed.id, rate: '1' },
    ] })).expect(403);
  });
});
