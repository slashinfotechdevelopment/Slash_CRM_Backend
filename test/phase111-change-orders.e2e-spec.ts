import { randomUUID } from 'node:crypto';
import { hash } from '../src/modules/commercial-documents/services/issued-documents.service';
import { records } from '../src/modules/commercial-engagement/utils/acceptance-values.util';
import { executionPermissions as p } from '../src/modules/projects/constants/execution-permissions.constants';
import { commercial, consent, publicDocs, tokenOf } from './commercial-document-fixture';
import { changes, executionFixture, projects } from './execution-fixture';
import { item, rules } from './quotation-fixture';

describe('Phase 11.1 Change Orders', () => {
  let f: Awaited<ReturnType<typeof executionFixture>>;
  const draft = (fields: Record<string, unknown> = {}) => ({
    subject: 'Additional verification', scope: 'Additional integration', requirements: 'Extend project scope',
    validUntil: '2099-12-31', items: [item('extra', { rate: '20' })], ...fields,
  });
  beforeAll(async () => { f = await executionFixture(); }, 55000);
  afterAll(async () => { await f?.app.close(); });

  it('freezes approval and PDF, binds public acceptance and increases only project net value', async () => {
    const acceptance = await f.acceptance();
    const project = await f.project({ source: { type: 'ACCEPTED_QUOTATION', acceptanceId: acceptance.id, lineKeys: ['base'] } });
    const role = await f.prisma.role.create({ data: { code: 'EXEC-' + randomUUID().slice(0, 8), name: 'Independent execution reviewer' } });
    await f.prisma.userRole.create({ data: { userId: f.scoped.id, roleId: role.id } });
    const { _max } = await f.prisma.quotationApprovalRule.aggregate({ _max: { priority: true } });
    const rule = (await f.api().post(rules).send({ version: 0, name: 'Isolated additional service approval', active: true,
      priority: (_max.priority ?? 0) + 1, amount: '20', currency: 'INR', matchMode: 'AND', departmentIds: [f.departmentId],
      businessTypes: ['DEVELOPMENT'], roleIds: [role.id] }).expect(201)).body.data;
    const gst = await f.taxCode('18', '9');
    const config = draft({ items: [item('extra', { rate: '100', taxMode: 'EXCLUSIVE', taxCodeId: gst.id })],
      placeState: '29', advance: { mode: 'PERCENT', value: '10' }, internalNotes: 'Private estimate fixture' });
    const root = projects + '/' + project.id + '/change-orders';
    const preview = (await f.api().post(root + '/preview').send(config).expect(201)).body.data.content;
    expect(preview.totals).toMatchObject({ selected: { net: '100.00', tax: '18.00', grandTotal: '118.00' },
      payment: { advance: '11.80', final: '106.20' } });
    const created = (await f.api().post(root).send(config).expect(201)).body.data;
    const actions = changes + '/' + created.id + '/actions';
    const act = (action: string, version: number, token?: string) => f.api(token).post(actions).send({ action, version });
    await act('ISSUE', 1).expect(409);
    const submitted = (await act('SUBMIT', 1).expect(201)).body.data;
    await act('APPROVE', submitted.version).expect(409);
    await f.grant(f.scoped.id, p.changeDecide, 'DEPARTMENT', 'DENY');
    await act('APPROVE', submitted.version, f.scoped.token).expect(403);
    await f.grant(f.scoped.id, p.changeDecide, 'DEPARTMENT');
    await f.prisma.quotationApprovalRule.update({ where: { id: rule.id }, data: { version: { increment: 1 } } });
    await act('APPROVE', submitted.version, f.scoped.token).expect(409);
    const refreshed = (await act('SUBMIT', submitted.version).expect(201)).body.data;
    const approved = (await act('APPROVE', refreshed.version, f.scoped.token).expect(201)).body.data;
    await f.api().post(actions).send({ action: 'ISSUE', version: approved.version, templateId: 'MissingLayoutFixture' }).expect(404);
    const unchanged = await f.prisma.changeOrder.findUniqueOrThrow({ where: { id: created.id }, select: { number: true } });
    expect(unchanged.number).toBeNull();
    expect(await f.prisma.organizationDocumentNumber.count({
      where: { documentType: 'CHANGE_ORDER', issuanceKey: created.id },
    })).toBe(0);
    const released = (await act('ISSUE', approved.version).expect(201)).body.data;
    expect(released.number).toMatch(/^C111\//);
    const pdfRoute = changes + '/' + created.id + '/revisions/' + released.revision.id;
    const rendered = (await f.api().post(pdfRoute + '/render').expect(201)).body.data;
    expect(rendered.state).toBe('READY');
    const internal = await f.api().get(pdfRoute + '/pdf').expect(200);
    expect(hash(internal.body)).toBe(rendered.sha256);
    const link = await f.link(rendered.id, ['view', 'download', 'accept', 'reject', 'request_revision']);
    const token = tokenOf(link.url);
    const view = await f.open.post(publicDocs + 'view').send({ token }).expect(200);
    expect(view.headers['referrer-policy']).toBe('no-referrer');
    expect(view.body.data.document).toMatchObject({ type: 'CHANGE_ORDER', totals: { grandTotal: '118.00' } });
    expect(JSON.stringify(view.body)).not.toMatch(/Private estimate fixture|approvalDigest|projectReference|departmentId|tokenHash/);
    const quoteValue = projects + '/' + project.id + '/commercial';
    expect((await f.api().get(quoteValue).expect(200)).body.data.netProjectRevenue).toBe('100.00');
    const selection = (await f.open.post(publicDocs + 'change-order/selection').send({ token }).expect(200)).body.data;
    const body = { token, ...consent(selection.configurationHash) };
    await f.open.post(publicDocs + 'change-order/accept').send({ ...body, configurationHash: '0'.repeat(64) }).expect(409);
    const [one, two] = await Promise.all([1, 2].map(() => f.open.post(publicDocs + 'change-order/accept').send(body).expect(200)));
    expect(two.body.data).toEqual(one.body.data);
    const accepted = await f.prisma.changeOrderAcceptance.findUniqueOrThrow({ where: { orderId: created.id } });
    expect(accepted.documentHash).toBe(rendered.sha256);
    expect(accepted.snapshotHash).toBe(hash(records(accepted.snapshot)));
    expect((await f.api().get(quoteValue).expect(200)).body.data.netProjectRevenue).toBe('200.00');
    expect(await f.prisma.quotationAcceptance.findUnique({ where: { id: acceptance.id } })).toEqual(acceptance);
    await f.api().post(commercial + rendered.id + '/links/' + link.id + '/revoke').expect(201);
    await f.open.post(publicDocs + 'change-order/accept').send(body).expect(404);
  }, 90000);

  it('preserves requested and released revisions while allowing authorized manual confirmation of the replacement', async () => {
    const project = await f.project();
    const created = (await f.api().post(projects + '/' + project.id + '/change-orders')
      .send(draft({ subject: 'Revision test', items: [item('smaller', { rate: '9' })] })).expect(201)).body.data;
    const prefix = changes + '/' + created.id;
    const issue = async (version: number) => (await f.api().post(prefix + '/actions')
      .send({ action: 'ISSUE', version }).expect(201)).body.data;
    const first = await issue(1);
    await f.api().post(prefix + '/revisions/' + first.revision.id + '/render').expect(201);
    const original = await f.prisma.commercialDocument.findUniqueOrThrow({ where: { id: first.document.id },
      select: { sha256: true, snapshot: true } });
    const firstLink = await f.link(first.document.id, ['view', 'request_revision']);
    await f.open.post(publicDocs + 'change-order/response').send({ token: tokenOf(firstLink.url),
      action: 'REVISION_REQUESTED', name: 'Expected Customer', message: 'Clarify handover' }).expect(200);
    const changed = (await f.api().post(prefix + '/actions').send({ action: 'REVISE',
      version: first.revision.version + 1, reason: 'Customer clarification' }).expect(201)).body.data;
    await f.open.post(publicDocs + 'view').send({ token: tokenOf(firstLink.url) }).expect(404);
    const second = await issue(changed.version);
    expect(second.number).toBe(first.number);
    await f.api().post(prefix + '/revisions/' + second.revision.id + '/render').expect(201);
    const expired = await f.link(second.document.id, ['view', 'accept']);
    await f.prisma.commercialLink.update({ where: { id: expired.id }, data: { expiresAt: new Date(0) } });
    await f.open.post(publicDocs + 'change-order/selection').send({ token: tokenOf(expired.url) }).expect(404);
    const route = commercial + second.document.id + '/change-order';
    await f.api(f.stranger.token).post(route + '/selection').expect(403);
    const selected = (await f.api().post(route + '/selection').expect(201)).body.data;
    const details = { ...consent(selected.configurationHash), channel: 'PHONE', confirmedAt: new Date().toISOString(),
      notes: 'Fixture confirmation reference CO-11.1-R2' };
    await f.api().post(route + '/accept').send(details).expect(201);
    await f.api().post(route + '/accept').send({ ...details, idempotencyKey: randomUUID() }).expect(409);
    expect(await f.prisma.changeOrderAcceptance.findUnique({ where: { orderId: created.id } })).toMatchObject({
      channel: 'PHONE', revisionId: second.revision.id, recordedById: f.manager.id, notes: details.notes,
    });
    expect(await f.prisma.commercialDocument.findUnique({ where: { id: first.document.id },
      select: { sha256: true, snapshot: true } })).toEqual(original);
  }, 90000);
});
