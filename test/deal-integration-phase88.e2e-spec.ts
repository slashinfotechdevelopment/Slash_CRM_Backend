import { dealFixture, deals, leads } from './deal-fixture';

describe('Catalog, Lead, Client and Deal integration', () => {
  let f: Awaited<ReturnType<typeof dealFixture>>;
  beforeAll(async () => { f = await dealFixture(); }, 45000);
  afterAll(async () => { await f?.app.close(); });

  it('converts Development, Course and all Internship variants for an existing Client', async () => {
    const client = await f.client('Phase 8 integration Client');
    const matrix = [
      { offering: f.fixed.id, plan: undefined, type: 'FIXED', payable: '350.5' },
      { offering: f.course.id, plan: f.coursePlan.id, type: 'COURSE', payable: '118' },
      { offering: f.internship.id, plan: f.free.id, type: 'FREE', payable: '0' },
      { offering: f.internship.id, plan: f.fee.id, type: 'FEE_BASED', payable: '149.95' },
      { offering: f.internship.id, plan: f.stipend.id, type: 'STIPEND_BASED', payable: '0' },
    ];
    for (const { offering, plan, type, payable } of matrix) {
      const lead = await f.lead({ serviceOfferingId: offering, offeringPlanId: plan });
      const result = await f.api().post(leads + '/' + lead.id + '/convert')
        .send({ clientId: client.id, deal: { ...f.draft(), serviceOfferingId: undefined } }).expect(200);
      const row = await f.prisma.deal.findUniqueOrThrow({ where: { sourceLeadId: lead.id } });
      expect(row).toMatchObject({ id: result.body.data.dealId, clientId: client.id, status: 'DRAFT',
        serviceOfferingId: offering, offeringPlanId: plan ?? null, pricingKind: type });
      expect(row.customerPayable.toString()).toBe(payable);
      expect((await f.prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe('CONVERTED');
      expect(await f.prisma.auditLog.count({ where: { module: 'deals', entityId: row.id } })).toBe(2);
      const confirmation = await f.api().post(deals + '/' + row.id + '/confirm').send({}).expect(200);
      expect(confirmation.body.data.confirmationSnapshot.catalog.pricingKind).toBe(type);
      expect(confirmation.body.data.confirmationSnapshot.stipendAmount).toBe(type === 'STIPEND_BASED' ? '1000.25' : null);
    }
    const result = await f.api().get(deals).query({ clientId: client.id, page: 2, limit: 2 }).expect(200);
    expect(result.body.data.pagination.total).toBe(5);
    expect(result.body.data.items).toHaveLength(2);
    await f.api().delete('/api/clients/' + client.id).expect(409);
  });
});
