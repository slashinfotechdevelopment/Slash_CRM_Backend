import { dealPermissions as p } from '../src/modules/deals/constants/deal-permissions.constants';
import { DealAuditService } from '../src/modules/deals/services/deal-audit.service';
import { dealFixture, deals, leads } from './deal-fixture';

describe('Atomic Lead conversion and legacy reconciliation', () => {
  let f: Awaited<ReturnType<typeof dealFixture>>;
  beforeAll(async () => { f = await dealFixture(); }, 45000);
  afterAll(async () => { await f?.app.close(); });

  const convert = (id: string, token?: string) => f.api(token).post(leads + '/' + id + '/convert');

  it('requires an explicit Client decision, reuses classification and records three entity histories', async () => {
    const source = await f.lead({ serviceOfferingId: f.fixed.id });
    const client = await f.client('Matched Client', { phone: source.phone });
    const other = await f.client('Other Client');
    const matches = (await f.api().get(leads + '/' + source.id + '/conversion/clients').expect(200)).body.data.items;
    expect(matches.map((row: { id: string }) => row.id)).toContain(client.id);
    expect(matches.map((row: { id: string }) => row.id)).not.toContain(other.id);
    await convert(source.id).send({ note: 'Old API payload' }).expect(400);
    await convert(source.id).send({ deal: f.draft() }).expect(400);
    const result = (await convert(source.id).send({
      clientId: client.id, deal: { ...f.draft(), serviceOfferingId: undefined }, note: 'Explicit client selection',
    }).expect(200)).body.data;
    expect(result).toMatchObject({ id: source.id, clientId: client.id, status: 'CONVERTED', dealId: expect.any(String) });
    const persisted = await f.prisma.deal.findUniqueOrThrow({ where: { sourceLeadId: source.id } });
    expect(persisted).toMatchObject({ status: 'DRAFT', clientId: client.id, serviceOfferingId: f.fixed.id });
    expect((await f.api().get(leads + '/' + source.id).expect(200)).body.data).toMatchObject({ hasBusinessDeal: true });
    for (const [module, entityId] of [['leads', source.id], ['clients', client.id], ['deals', result.dealId]]) {
      expect(await f.prisma.auditLog.count({ where: { module, entityId } })).toBeGreaterThan(0);
    }
    await convert(source.id).send({ clientId: client.id, deal: f.draft() }).expect(409);
    await f.api().put(leads + '/' + source.id).send({ status: 'NEW' }).expect(400);
    await f.api().put(leads + '/' + source.id).send({ serviceOfferingId: f.hourly.id }).expect(400);
  });

  it('serializes concurrent new Client conversions with no orphan Client or login', async () => {
    const source = await f.lead();
    const newClient = f.clientInput('Concurrent ' + source.leadCode);
    const body = { newClient, deal: f.draft() };
    const results = await Promise.all([convert(source.id).send(body), convert(source.id).send(body)]);
    expect(results.map(result => result.status).sort()).toEqual([200, 409]);
    const rows = await f.prisma.client.findMany({ where: { displayName: newClient.displayName } });
    expect(rows).toHaveLength(1);
    expect(rows[0].phone).toBe(source.normalizedPhone);
    expect(rows[0]).not.toHaveProperty('clientProfileId');
    expect(await f.prisma.deal.count({ where: { sourceLeadId: source.id, clientId: rows[0].id } })).toBe(1);
  });

  it('rolls back business rows and activity when Deal audit fails', async () => {
    const source = await f.lead();
    const newClient = f.clientInput('Rollback ' + source.leadCode);
    const existingAudit = await f.prisma.auditLog.count({ where: { module: 'clients' } });
    const audit = jest.spyOn(f.app.get(DealAuditService), 'record').mockRejectedValueOnce(new Error('isolated audit failure'));
    try { await convert(source.id).send({ newClient, deal: f.draft() }).expect(500); }
    finally { audit.mockRestore(); }
    expect(await f.prisma.client.count({ where: { displayName: newClient.displayName } })).toBe(0);
    expect(await f.prisma.deal.count({ where: { sourceLeadId: source.id } })).toBe(0);
    expect(await f.prisma.auditLog.count({ where: { module: 'clients' } })).toBe(existingAudit);
    expect(await f.prisma.lead.findUnique({ where: { id: source.id } })).toMatchObject({ status: 'QUALIFIED', convertedAt: null });
  });

  it('restricts conversion by Lead, client, Deal and catalog permission', async () => {
    const source = await f.lead();
    const client = await f.client('Restricted Conversion Client');
    const input = { clientId: client.id, deal: f.draft() };
    const actor = f.scoped.id;
    const token = f.scoped.token;
    await f.grant(actor, p.convert);
    await f.grant(actor, 'leads.update');
    await convert(source.id, token).send(input).expect(403);
    await f.grant(actor, 'leads.view', 'OWN');
    await convert(source.id, token).send(input).expect(404);
    await f.grant(actor, 'leads.view', 'DEPARTMENT');
    await f.grant(actor, 'catalog.select', 'DEPARTMENT');
    await convert(source.id, token).send(input).expect(403);
    await f.grant(actor, 'clients.view', 'OWN');
    await convert(source.id, token).send(input).expect(404);
    await f.grant(actor, 'clients.view', 'DEPARTMENT');
    await f.grant(actor, p.view, 'DEPARTMENT');
    await convert(source.id, token).send(input).expect(403);
    await f.grant(actor, p.create, 'DEPARTMENT');
    await f.grant(actor, 'catalog.select', 'ALL', 'DENY');
    await convert(source.id, token).send(input).expect(403);
    expect(await f.prisma.deal.count({ where: { sourceLeadId: source.id } })).toBe(0);
  });

  it('reconciles an existing Client and Deal with a legacy Lead while preserving the conversion date and actor', async () => {
    const source = await f.lead();
    const client = await f.client('Legacy converted client');
    const deal = await f.addDeal(client.id);
    const date = new Date('2026-10-11T12:00:00Z');
    await f.prisma.lead.update({ where: { id: source.id }, data: {
      status: 'CONVERTED', convertedAt: date, convertedById: f.manager.id,
    } });
    const converted = leads + '/' + source.id;
    await convert(source.id).send({ clientId: client.id, deal: f.draft() }).expect(409);
    const result = (await f.api().post(converted + '/reconcile-conversion').send({
      clientId: client.id, existingDealId: deal.id, note: 'Confirmed legacy reference',
    }).expect(200)).body.data;
    expect(result).toMatchObject({ dealId: deal.id, status: 'CONVERTED', convertedAt: date.toISOString(), convertedById: f.manager.id });
    expect((await f.api().get(deals + '/' + deal.id + '/audit').expect(200)).body.data.items)
      .toEqual(expect.arrayContaining([expect.objectContaining({ entityType: 'DEAL_CONVERSION_RECONCILIATION' })]));
    await f.api().post(converted + '/reconcile-conversion').send({
      clientId: client.id, existingDealId: deal.id, note: 'Duplicate link',
    }).expect(409);
  });
});
