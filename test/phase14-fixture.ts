import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { documentPermissions } from '../src/modules/settings/documents/constants/document-permissions.constants';
import { supportPermissions } from '../src/modules/support/constants/support-permissions.constants';
import { dealFixture } from './deal-fixture';

export const support = '/api/support/';
export const publicSupport = '/api/public/support/';

export async function supportFixture(phase: 'phase14' | 'phase16' = 'phase14') {
  const target = phase === 'phase14' ? /^slash_legacy_test_phase14_(fresh|upgrade)_[a-f0-9]{10}$/ :
    /^slash_legacy_test_phase16_restore_[a-f0-9]{12}$/;
  expect(process.env.DB_NAME).toMatch(target);
  const f = await dealFixture();
  try {
    const nonce = randomUUID().slice(0, 8);
    for (const permission of [...Object.values(supportPermissions), ...Object.values(documentPermissions),
      'tasks.view', 'tasks.create', 'tasks.assign', 'work_logs.view', 'work_logs.record']) {
      await f.grant(f.manager.id, permission);
    }
    for (const permission of ['clients.view', 'support_tickets.view', 'support_tickets.reports']) await f.grant(f.scoped.id, permission, 'ASSIGNED');
    const client = await f.client('Support customer ' + nonce);
    const otherClient = await f.client('Independent customer ' + nonce);
    const contact = await f.prisma.clientContact.create({ data: { clientId: client.id, createdById: f.manager.id,
      name: 'Support Contact', email: 'support-contact-' + nonce + '@example.invalid' } });
    const category = (await f.api().patch(support + 'settings/categories/new')
      .send({ name: 'Customer operations ' + nonce, position: 1, active: true, color: '#312e81' }).expect(200)).body.data;
    const subcategory = (await f.api().patch(support + 'settings/categories/new')
      .send({ name: 'Documents ' + nonce, parentId: category.id, position: 1, active: true }).expect(200)).body.data;
    const priority = (await f.api().patch(support + 'settings/priorities/new')
      .send({ name: 'Normal ' + nonce, position: 1, active: true }).expect(200)).body.data;
    await f.prisma.organizationDocumentNumbering.upsert({ where: { documentType: 'TICKET' }, update: {},
      create: { documentType: 'TICKET', prefix: 'TEST-TKT', separator: '/', padding: 5, yearFormat: 'NONE', resetPolicy: 'NEVER' } });
    const input = (fields: Record<string, unknown> = {}) => ({
      requestKey: randomUUID(), subject: 'Ticket ' + nonce, description: 'A detailed support ticket fixture.',
      requesterName: 'Fixture requester', type: 'CUSTOMER_SUPPORT', source: 'PHONE',
      clientId: client.id, contactId: contact.id, categoryId: category.id, subcategoryId: subcategory.id,
      priorityId: priority.id, ...fields,
    });
    const create = async (fields: Record<string, unknown> = {}) =>
      (await f.api().post(support + 'tickets').send(input(fields)).expect(201)).body.data;
    const internal = () => create({ type: 'INTERNAL_SUPPORT', clientId: undefined, contactId: undefined });
    const endpoint = (id: string, suffix = '') => support + 'tickets/' + id + suffix;
    const change = async (ticket: { id: string; version: number }, status: string, reason?: string) =>
      (await f.api().patch(endpoint(ticket.id, '/status')).send({ version: ticket.version, status, reason }).expect(200)).body.data;
    const publicApi = (token: string) => request.agent(f.app.getHttpServer()).set('Authorization', 'Support ' + token);
    const tokenFrom = (url: string) => new URL(url).hash.slice(1);
    const submissionLink = async () => (await f.api().post(support + 'submission-links')
      .send({ clientId: client.id, contactId: contact.id }).expect(201)).body.data;
    const trackingLink = async (id: string) => (await f.api().post(endpoint(id, '/links')).send({}).expect(201)).body.data;
    return { ...f, client, otherClient, contact, category, subcategory, priority, nonce, input, create, internal, endpoint,
      change, publicApi, tokenFrom, submissionLink, trackingLink, anonymous: request(f.app.getHttpServer()) };
  } catch (error) {
    await f.app.close();
    throw error;
  }
}
