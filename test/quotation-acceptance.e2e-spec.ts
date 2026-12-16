import { ConflictException } from '@nestjs/common';
import { QuotationAcceptanceService } from '../src/modules/commercial-engagement/services/quotation-acceptance.service';
import { randomUUID } from 'node:crypto';
import { commercialPermissions as p } from '../src/modules/commercial-documents/constants/document-permissions.constants';
import { hash } from '../src/modules/commercial-documents/services/issued-documents.service';
import { records } from '../src/modules/commercial-engagement/utils/acceptance-values.util';
import { quotationPermissions } from '../src/modules/quotations/constants/quotation-permissions.constants';
import { commercial, commercialFixture, consent, publicDocs, tokenOf } from './commercial-document-fixture';
import { item, quotes, rules } from './quotation-fixture';

describe('Phase 10.2 public and manual quotation acceptance', () => {
  let f: Awaited<ReturnType<typeof commercialFixture>>;
  let approvalRole: string;
  beforeAll(async () => {
    f = await commercialFixture();
    const role = await f.prisma.role.create({ data: { code: 'COM-APP-' + randomUUID().slice(0, 8), name: 'Isolated commercial reviewer' } });
    approvalRole = role.id;
    await f.prisma.userRole.create({ data: { userId: f.scoped.id, roleId: role.id } });
    for (const code of [quotationPermissions.view, quotationPermissions.decide, quotationPermissions.history, p.responses])
      await f.grant(f.scoped.id, code, 'DEPARTMENT');
  }, 55000);
  afterAll(async () => { await f?.app.close(); });

  it('binds bearer links to an exact revision, recalculates the selection and requires fresh consent after independent approval', async () => {
    const order = await f.prisma.quotationApprovalRule.aggregate({ _max: { priority: true } });
    const priority = (order._max.priority ?? 0) + 1;
    await f.api().post(rules).send({ version: 0, name: 'Independent test reviewer', active: true, priority, amount: '90',
      currency: 'INR', matchMode: 'AND', departmentIds: [f.departmentId], businessTypes: ['CUSTOM'], roleIds: [approvalRole] }).expect(201);
    const secret = 'Internal cost ' + randomUUID();
    const quote = await f.createQuote({ subject: 'Accept an isolated commercial offer', internalNotes: secret, terms: 'Fixture terms',
      advance: { mode: 'PERCENT', value: '20' },
      items: [item('required', { description: 'Website base', rate: '100' }),
        item('optional', { description: 'Extra reporting', rate: '45', optional: true, selected: false })] });
    await f.api().put(quotes + '/' + quote.id + '/costs').send({ version: 1,
      entries: [{ description: secret, category: 'OPERATIONS', quantity: '1', unitCost: '14.21' }] }).expect(200);
    await f.action(quote.id, 'submit', 2).expect(200);
    await f.action(quote.id, 'approve', 3, 1, f.scoped.token).expect(200);
    const issued = await f.issue({ id: quote.id, version: 4 }, 'quotation-modern');
    expect(issued.document.state).toBe('READY');
    const snapshot = (await f.prisma.quotationRevision.findFirstOrThrow({ where: { quotationId: quote.id } })).issuedSnapshot;

    const share = await f.link(issued.document.id, ['view', 'download', 'accept', 'reject', 'request_revision']);
    const token = tokenOf(share.url);
    expect(await f.prisma.commercialLink.findUnique({ where: { id: share.id }, select: { tokenHash: true } })).toEqual({ tokenHash: hash(token) });
    const shared = await f.open.post(publicDocs + 'view').send({ token }).expect(200);
    expect(shared.headers['referrer-policy']).toBe('no-referrer');
    expect(shared.headers['cache-control']).toContain('no-store');
    expect(shared.headers['x-robots-tag']).toContain('noindex');
    expect(JSON.stringify(shared.body)).not.toContain(secret);
    expect(JSON.stringify(shared.body)).not.toMatch(/unitCost|estimatedCost|coverageKey|departmentId|preparedBy|tokenHash/);
    expect(hash((await f.open.post(publicDocs + 'pdf').send({ token }).expect(200)).body)).toBe(issued.document.sha256);
    await f.open.post(publicDocs + 'view').send({ token: 'A'.repeat(43) }).expect(404);
    await f.open.post(publicDocs + 'selection').send({ token, optionalKeys: ['required'] }).expect(400);

    const base = (await f.open.post(publicDocs + 'selection').send({ token, optionalKeys: [] }).expect(200)).body.data;
    expect(base).toMatchObject({ requiresApproval: false, selected: { totals: { grandTotal: '100.00' },
      payment: { advance: '20.00', final: '80.00' } } });
    const upgraded = (await f.open.post(publicDocs + 'selection').send({ token, optionalKeys: ['optional'] }).expect(200)).body.data;
    expect(upgraded).toMatchObject({ requiresApproval: true, selected: { totals: { grandTotal: '145.00' },
      payment: { advance: '29.00', final: '116.00' } } });
    const agreement = { token, ...consent(upgraded.configurationHash, ['optional']) };
    const pending = (await f.open.post(publicDocs + 'accept').send(agreement).expect(200)).body.data;
    expect(pending.status).toBe('PENDING_APPROVAL');
    expect(await f.prisma.quotationAcceptance.count({ where: { quotationId: quote.id } })).toBe(0);
    const review = quotes + '/' + quote.id + '/customer-responses';
    const queue = (await f.api(f.scoped.token).get(review).expect(200)).body.data.requests;
    const target = queue.find((entry: { state: string }) => entry.state === 'PENDING');
    const decision = review + '/' + target.id + '/decision';
    await f.api().post(decision).send({ decision: 'APPROVED' }).expect(403);
    await f.api(f.scoped.token).post(decision).send({ decision: 'APPROVED' }).expect(201);
    await f.open.post(publicDocs + 'accept').send(agreement).expect(409);
    const approved = (await f.open.post(publicDocs + 'selection').send({ token, optionalKeys: ['optional'] }).expect(200)).body.data;
    expect(approved.requiresApproval).toBe(false);
    const final = { ...agreement, configurationHash: approved.configurationHash };
    await f.grant(f.scoped.id, quotationPermissions.decide, 'DEPARTMENT', 'DENY');
    await f.open.post(publicDocs + 'accept').send(final).expect(409);
    expect(await f.prisma.quotationAcceptance.count({ where: { quotationId: quote.id } })).toBe(0);
    await f.grant(f.scoped.id, quotationPermissions.decide, 'DEPARTMENT');
    const accepted = (await f.open.post(publicDocs + 'accept').send(final).expect(200)).body.data;
    const replay = (await f.open.post(publicDocs + 'accept').send(final).expect(200)).body.data;
    expect(replay).toEqual(accepted);
    expect(accepted.status).toBe('ACCEPTED');
    const row = await f.prisma.quotationAcceptance.findUniqueOrThrow({ where: { quotationId: quote.id } });
    expect(row.acceptedHash).toBe(hash(records(row.acceptedSnapshot)));
    expect(row.documentHash).toBe(issued.document.sha256);
    expect(row).toMatchObject({ customerName: 'Isolated Customer', actorId: null, channel: 'PUBLIC_LINK' });
    expect(row.acceptedSnapshot).toMatchObject({ configuration: { selectedOptionalKeys: ['optional'] }, approval: { decidedById: f.scoped.id } });
    expect((await f.prisma.quotationRevision.findUniqueOrThrow({ where: { id: row.revisionId } })).issuedSnapshot).toEqual(snapshot);
    await f.open.post(publicDocs + 'response').send({ token, action: 'REJECTED', name: 'Isolated Customer' }).expect(409);
    await f.api().patch(quotes + '/' + quote.id).send({ version: 5, subject: 'Attempt to edit accepted document' }).expect(409);
    await f.action(quote.id, 'revise', 5).expect(409);
    await f.action(quote.id, 'cancel', 5, 1, undefined, 'Not permitted').expect(409);
    expect((await f.get(quote.id).expect(200)).body.data.customerState).toBe('ACCEPTED');
    await f.api(f.stranger.token).get(quotes + '/' + quote.id + '/acceptance').expect(403);
  }, 95000);

  it('serializes disjoint quotations for one Deal and retains manually recorded identity and evidence', async () => {
    const deal = await f.addDeal(f.quoteClient.id);
    const quotesForDeal = await Promise.all(['A', 'B'].map(subject => f.createQuote({
      dealId: deal.id, subject, items: [item('primary', { rate: '30' })] })));
    const docs = await Promise.all(quotesForDeal.map(q => f.issue(q)));
    expect(docs.every(x => x.document.state === 'READY')).toBe(true);
    const inputs = await Promise.all(docs.map(async (doc, index) => {
      const endpoint = commercial + doc.document.id;
      const checked = (await f.api().post(endpoint + '/customer-selection').send({ optionalKeys: [] }).expect(201)).body.data;
      const raw = (await f.api().get(quotes + '/' + quotesForDeal[index].id + '/revisions/1/document/pdf').expect(200)).body as Buffer;
      const evidence = (await f.api().post(endpoint + '/acceptance-evidence').attach('file', raw, 'signed-note.pdf').expect(201)).body.data;
      return { endpoint, body: { ...consent(checked.configurationHash), channel: 'PHONE', confirmedAt: new Date().toISOString(),
        notes: 'Isolated call and supporting note', evidenceIds: [evidence.id] } };
    }));
    const concurrent = await Promise.all(inputs.map(entry => f.api().post(entry.endpoint + '/manual-acceptance').send(entry.body)));
    expect(concurrent.map(value => value.status).sort()).toEqual([201, 409]);
    const winner = concurrent.findIndex(value => value.status === 201);
    const accepted = await f.prisma.quotationAcceptance.findUniqueOrThrow({ where: { dealId: deal.id }, include: { attachments: true } });
    expect(accepted).toMatchObject({ channel: 'PHONE', actorId: f.manager.id, notes: 'Isolated call and supporting note',
      quotationId: quotesForDeal[winner].id });
    expect(accepted.attachments).toHaveLength(1);
    expect(accepted.recordedAt.getTime()).toBeGreaterThanOrEqual(accepted.confirmedAt.getTime());
    const evidenceRoute = inputs[winner].endpoint + '/acceptance-evidence/' + accepted.attachments[0].mediaId;
    await f.api().get(evidenceRoute).expect(200);
    await f.grant(f.manager.id, p.acceptance, 'ALL', 'DENY');
    await f.api().get(evidenceRoute).expect(403);
    await f.grant(f.manager.id, p.acceptance);
    await f.grant(f.scoped.id, p.acceptance, 'OWN');
    await f.api(f.scoped.token).get(evidenceRoute).expect(404);
    const summary = (await f.api().get('/api/deals/' + deal.id + '/accepted-quotation').expect(200)).body.data;
    expect(summary.quotationId).toBe(accepted.quotationId);
    expect((await f.prisma.deal.findUniqueOrThrow({ where: { id: deal.id } })).status).toBe(deal.status);
  }, 95000);

  it('applies link revocation and expiry, keeps a requested revision open, and rolls back audit with failed acceptance', async () => {
    const quote = await f.createQuote({ items: [item('plain', { rate: '30' })] });
    const issued = await f.issue(quote);
    const caps = ['view', 'accept', 'reject', 'request_revision'];
    const first = await f.link(issued.document.id, caps);
    const base = commercial + issued.document.id + '/links';
    await f.api().post(base + '/' + first.id + '/revoke').send({}).expect(201);
    await f.open.post(publicDocs + 'view').send({ token: tokenOf(first.url) }).expect(404);
    const second = await f.link(issued.document.id, caps);
    await f.prisma.commercialLink.update({ where: { id: second.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await f.open.post(publicDocs + 'view').send({ token: tokenOf(second.url) }).expect(404);
    const token = tokenOf((await f.link(issued.document.id, caps)).url);
    await f.open.post(publicDocs + 'response').send({ token, action: 'REVISION_REQUESTED', name: 'Fixture' }).expect(400);
    await f.open.post(publicDocs + 'response').send({ token, action: 'REVISION_REQUESTED', name: 'Fixture', message: 'Change timeline' }).expect(200);
    expect((await f.open.post(publicDocs + 'view').send({ token }).expect(200)).body.data.status).toBe('REVISION_REQUESTED');
    const selection = (await f.open.post(publicDocs + 'selection').send({ token, optionalKeys: [] }).expect(200)).body.data;
    await f.open.post(publicDocs + 'accept').send({ token, ...consent(selection.configurationHash), amountAgree: false }).expect(400);
    expect(await f.prisma.quotationAcceptance.count({ where: { quotationId: quote.id } })).toBe(0);
    const service = f.app.get(QuotationAcceptanceService) as unknown as { audit: () => Promise<unknown> };
    const audit = jest.spyOn(service, 'audit').mockRejectedValueOnce(new ConflictException('Isolated audit failure'));
    try {
      await f.open.post(publicDocs + 'accept').send({ token, ...consent(selection.configurationHash) }).expect(409);
      expect(audit).toHaveBeenCalled();
      expect(await f.prisma.quotationAcceptance.count({ where: { quotationId: quote.id } })).toBe(0);
    } finally { audit.mockRestore(); }
    await f.open.post(publicDocs + 'response').send({ token, action: 'REJECTED', name: 'Fixture' }).expect(200);
    expect((await f.get(quote.id).expect(200)).body.data.customerState).toBe('REJECTED');
    await f.open.post(publicDocs + 'accept').send({ token, ...consent(selection.configurationHash) }).expect(409);
    const persisted = await f.prisma.customerResponse.findMany({ where: { revision: { quotationId: quote.id } } });
    expect(persisted.map(value => value.action).sort()).toEqual(['REJECTED', 'REVISION_REQUESTED']);
    expect(await f.prisma.auditLog.count({ where: { entityType: 'CustomerResponse', entityId: { in: persisted.map(value => value.id) } } })).toBe(2);
  }, 90000);
});
