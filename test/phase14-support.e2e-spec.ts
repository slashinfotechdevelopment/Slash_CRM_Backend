import { randomUUID } from 'node:crypto';
import { SupportStatus } from '../src/generated/prisma/enums';
import { publicSupport, support, supportFixture } from './phase14-fixture';

jest.setTimeout(90000);
let f: Awaited<ReturnType<typeof supportFixture>>;
beforeAll(async () => {
  process.env.SLASH_PUBLIC_DOCUMENT_ORIGIN = 'http://127.0.0.1:5174';
  f = await supportFixture();
});
afterAll(async () => {
  await f?.app.close();
  delete process.env.SLASH_PUBLIC_DOCUMENT_ORIGIN;
});

describe('Phase 14 support', () => {
  it('numbers both ticket types and serializes identical creation retries', async () => {
    const draft = f.input();
    const requests = await Promise.all([1, 2, 3].map(() => f.api().post(support + 'tickets').send(draft).expect(201)));
    const ticket = requests[0].body.data;
    expect(requests.map(r => r.body.data.id)).toEqual([ticket.id, ticket.id, ticket.id]);
    const internal = await f.internal();
    expect(internal.number).not.toEqual(ticket.number);
    expect(internal.client).toBeNull();
    expect(internal.requesterId).toBe(f.manager.id);
    await f.api().post(support + 'tickets').send({ ...draft, subject: 'Changed on retry' }).expect(409);
    await f.api().post(support + 'tickets').send(f.input({ clientId: f.otherClient.id })).expect(404);
    const wrongCategory = await f.prisma.supportCategory.create({ data: { name: 'Unrelated master ' + f.nonce } });
    await f.api().post(support + 'tickets').send(f.input({ categoryId: wrongCategory.id })).expect(409);
    expect(await f.prisma.organizationDocumentNumber.count({ where: { documentType: 'TICKET',
      number: { in: [ticket.number, internal.number] } } })).toBe(2);
  });

  it('checks independent related CRM access and cross-Client ownership', async () => {
    const ticket = await f.create();
    const existing = await f.addDeal(f.client.id);
    const other = await f.addDeal(f.otherClient.id);
    const target = f.endpoint(ticket.id, '/references');
    await f.api().post(target).send({ kind: 'DEAL', id: other.id }).expect(404);
    await f.api().post(target).send({ kind: 'DEAL', id: existing.id, primary: true }).expect(201);
    await f.api().post(target).send({ kind: 'OFFERING', id: f.custom.id, primary: true }).expect(409);
    await f.api().post(target).send({ kind: 'OFFERING', id: f.course.id }).expect(201);
    const data = (await f.api().get(target).expect(200)).body.data;
    expect(data).toHaveLength(2);
    expect(data[0]).toMatchObject({ kind: 'DEAL', primary: true });
    const related = (await f.api().get(support + 'reports').query({ offeringId: f.course.id }).expect(200)).body.data;
    expect(related.items).toEqual([expect.objectContaining({ id: ticket.id })]);
    await f.grant(f.manager.id, 'deals.view', 'ALL', 'DENY');
    expect((await f.api().get(target).expect(200)).body.data.map((r: { kind: string }) => r.kind)).toEqual(['OFFERING']);
    await f.grant(f.manager.id, 'deals.view');
  });

  it('enforces assignment, lifecycle transitions, notes, scans and private downloads', async () => {
    const ticket = await f.create();
    const target = f.endpoint(ticket.id);
    await f.api().patch(target + '/status').send({ version: ticket.version, status: 'CLOSED' }).expect(409);
    await f.api().patch(target + '/assignment').send({ version: ticket.version, departmentId: f.other.id,
      assigneeId: f.manager.id, reason: 'Invalid department assignment' }).expect(409);
    const assign = (version: number, assigneeId: string) => f.api().patch(target + '/assignment')
      .send({ version, assigneeId, departmentId: f.departmentId, reason: 'Route to eligible support agent' });
    const assigned = (await assign(ticket.version, f.manager.id).expect(200)).body.data;
    await assign(ticket.version, f.scoped.id).expect(409);
    const reassigned = (await assign(assigned.version, f.scoped.id).expect(200)).body.data;
    const active = await f.change(reassigned, 'IN_PROGRESS');
    await f.api().patch(target + '/status').send({ version: active.version, status: 'ON_HOLD' }).expect(400);
    const publicReply = (await f.api().post(target + '/replies').send({ body: 'I am investigating this report.' }).expect(201)).body.data;
    const note = (await f.api().post(target + '/notes').send({ body: 'Private note <b>escaped</b>' }).expect(201)).body.data;
    const tracking = f.publicApi(f.tokenFrom((await f.trackingLink(ticket.id)).url));
    const payload = (await tracking.get(publicSupport + 'tracking').expect(200).expect('Cache-Control', /no-store/)).body.data;
    expect(payload.messages.items.map((m: { id: string }) => m.id)).toEqual([publicReply.id]);
    expect(JSON.stringify(payload)).not.toMatch(/Private note|assignee|department|clientId|audit/i);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aEjcAAAAASUVORK5CYII=', 'base64');
    const attach = (id: string) => f.api().post(target + '/messages/' + id + '/attachments')
      .attach('file', png, { filename: 'proof.png', contentType: 'image/png' });
    const mediaBefore = await f.prisma.media.count();
    f.setScannerEnabled(false);
    await attach(publicReply.id).expect(503);
    expect(await f.prisma.media.count()).toBe(mediaBefore);
    f.setScannerEnabled(true);
    f.setScan('FAILED');
    await attach(publicReply.id).expect(503);
    expect(await f.prisma.media.count()).toBe(mediaBefore);
    f.setScan('CLEAN');
    const privateFile = (await attach(note.id).expect(201)).body.data;
    const publicFile = (await attach(publicReply.id).expect(201)).body.data;
    await tracking.get(publicSupport + 'tracking/attachments/' + privateFile.id).expect(404);
    await tracking.get(publicSupport + 'tracking/attachments/' + publicFile.id).expect(200).expect('Content-Type', /image\/png/);
    const resolved = await f.change(active, 'RESOLVED', 'The requested account update has been completed.');
    const closed = await f.change(resolved, 'CLOSED');
    await f.change(closed, 'REOPENED', 'The issue has returned after testing.');
    const history = await f.prisma.supportEvent.findMany({ where: { ticketId: ticket.id } });
    expect(history.map(event => event.kind)).toEqual(expect.arrayContaining(['ASSIGNED', 'REASSIGNED', 'RESOLVED', 'CLOSED', 'REOPENED']));
    expect(await f.prisma.auditLog.count({ where: { entityId: ticket.id, module: 'support' } })).toBe(history.length);
  });

  it('isolates submission and tracking capabilities, including revocation and expiry', async () => {
    const link = await f.submissionLink();
    const customer = f.publicApi(f.tokenFrom(link.url));
    const data = { requestKey: randomUUID(), subject: 'Customer online request ' + f.nonce, requesterName: 'Guest',
      description: 'I need help with my account details.', categoryId: f.category.id, priorityId: f.priority.id };
    await customer.get(publicSupport + 'tracking').expect(404);
    const sent = await Promise.all([customer.post(publicSupport + 'submission').send(data).expect(201),
      customer.post(publicSupport + 'submission').send(data).expect(201)]);
    expect(sent[0].body.data).toEqual(sent[1].body.data);
    const trackingToken = f.tokenFrom(sent[0].body.data.trackingUrl);
    const track = f.publicApi(trackingToken);
    await track.post(publicSupport + 'submission').send(data).expect(404);
    const ticket = (await track.get(publicSupport + 'tracking').expect(200)).body.data.ticket;
    await track.post(publicSupport + 'tracking/replies').send({ body: 'Here is additional information.' }).expect(201);
    await track.post(publicSupport + 'tracking/status').send({ status: 'CANCELLED', version: ticket.version }).expect(409);
    const active = await f.change(ticket, 'IN_PROGRESS');
    const resolved = await f.change(active, 'RESOLVED', 'Validated the requester account details.');
    const confirmed = (await track.post(publicSupport + 'tracking/status').send({ status: 'CLOSED', version: resolved.version }).expect(200)).body.data;
    await track.post(publicSupport + 'tracking/status').send({ status: 'REOPENED', version: confirmed.version,
      reason: 'The account still needs support.' }).expect(200);
    const links = (await f.api().get(f.endpoint(ticket.id, '/links')).expect(200)).body.data;
    await f.prisma.supportCustomerLink.update({ where: { id: links[0].id }, data: { expiresAt: new Date(0) } });
    await track.get(publicSupport + 'tracking').expect(410).expect('Cache-Control', /no-store/);
    await f.api().patch(support + 'links/' + link.id + '/revoke').send({}).expect(200);
    await customer.get(publicSupport + 'submission').expect(410);
    expect(await f.prisma.supportTicket.findUnique({ where: { id: ticket.id }, select: { status: true } })).toEqual({ status: 'REOPENED' });
  });

  it('links shared Tasks and recorded Work Logs and protects dashboard exports with scoped DENY', async () => {
    const ticket = await f.internal();
    const other = await f.internal();
    const task = (await f.api().post(f.endpoint(ticket.id, '/tasks')).send({ title: 'Support internal Task',
      description: 'Review the internal support workflow' }).expect(201)).body.data;
    await f.api().post(f.endpoint(other.id, '/tasks/link')).send({ taskId: task.id }).expect(409);
    const at = new Date(Date.now() - 120_000);
    await f.api().post('/api/work-logs').send({ taskId: task.id, description: 'Recorded support work',
      startedAt: at.toISOString(), durationSeconds: 60 }).expect(201);
    const work = (await f.api().get(f.endpoint(ticket.id, '/work')).expect(200)).body.data;
    expect(work.tasks).toEqual([expect.objectContaining({ id: task.id })]);
    expect(work.work).toEqual([expect.objectContaining({ recordedSeconds: 60, taskId: task.id })]);
    expect(JSON.stringify(work)).not.toMatch(/costSnapshot|employeeCost/);
    const rollup = (await f.api().get(support + 'dashboard').query({ search: ticket.number }).expect(200)).body.data;
    expect(rollup.status[SupportStatus.OPEN]).toBe(1);
    expect(rollup.total).toBe(1);
    expect(rollup.firstResponse).toEqual({ averageMs: null, count: 0 });
    expect((await f.api(f.scoped.token).get(support + 'dashboard').query({ search: ticket.number }).expect(200)).body.data.total).toBe(0);
    await f.api(f.scoped.token).get(f.endpoint(ticket.id)).expect(404);
    const csv = await f.api().get(support + 'reports/export').query({ search: ticket.number, format: 'csv' }).expect(200);
    expect(csv.text).toContain(ticket.number);
    await f.api().get(support + 'reports/export').query({ format: 'xlsx' }).expect(200).expect('Content-Type', /spreadsheet/);
    await f.grant(f.manager.id, 'support_tickets.export', 'ALL', 'DENY');
    await f.api().get(support + 'reports/export').query({ format: 'csv' }).expect(403);
    await f.grant(f.manager.id, 'support_tickets.export');
    await f.anonymous.get(support + 'tickets').expect(401);
    await f.api(f.stranger.token).get(support + 'tickets').expect(403);
  });
});
