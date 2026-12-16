import { randomUUID } from 'node:crypto';
import { EmailService } from '../src/common/email/email.service';
import { CommercialPdfService } from '../src/modules/commercial-documents/services/commercial-pdf.service';
import { commercialPermissions as permissions } from '../src/modules/commercial-documents/constants/document-permissions.constants';
import { builtIn } from '../src/modules/commercial-documents/utils/document-template-config.util';
import { hash, IssuedDocumentsService } from '../src/modules/commercial-documents/services/issued-documents.service';
import { previewDay } from '../src/modules/settings/documents/services/document-numbering.service';
import { artifact, commercial, commercialFixture, proposals, publicDocs, templates, tokenOf } from './commercial-document-fixture';
import { item, quotes } from './quotation-fixture';

const referenceDate = () => {
  const date = new Date(previewDay(undefined) + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + 20);
  return date.toISOString().slice(0, 10);
};

describe('Phase 10.2 private documents and proposals', () => {
  let f: Awaited<ReturnType<typeof commercialFixture>>;
  beforeAll(async () => { f = await commercialFixture(); }, 55000);
  afterAll(async () => { await f?.app.close(); });

  it('publishes immutable templates, generates multipage drafts without allocation, and retains issued bytes after layout changes', async () => {
    const config = builtIn('MODERN');
    const created = (await f.api().post(templates).send({ type: 'QUOTATION', name: 'Document ' + randomUUID(),
      configuration: config }).expect(201)).body.data;
    const update = (action: string, version: number, more = {}) => f.api().post(templates + '/' + created.id + '/' + action)
      .send({ version, ...more }).expect(201);
    await f.grant(f.manager.id, permissions.templatePublish, 'ALL', 'DENY');
    await f.api().post(templates + '/' + created.id + '/publish').send({ version: 1 }).expect(403);
    await f.grant(f.manager.id, permissions.templatePublish);
    await update('publish', 1);
    await update('activate', 2);
    await update('default', 3);
    await f.api(f.stranger.token).get(templates).query({ type: 'QUOTATION' }).expect(403);
    await f.api().post(templates).send({ type: 'QUOTATION', name: 'Rejected invalid layout',
      configuration: { ...config, primary: 'url(https://example.invalid/)' } }).expect(400);

    const quote = await f.createQuote({ subject: 'Multipage quotation हिंदी', terms: 'Commercial terms हिंदी',
      internalNotes: 'PRIVATE-NOTES-MARKER', items: Array.from({ length: 27 }, (_, i) => item('line' + i,
        { description: 'Delivery scope ' + i + ' ' + 'Detailed multilingual text हिंदी with wrapping. '.repeat(12) })) });
    const endpoint = quotes + '/' + quote.id + '/revisions/1/document';
    const countBefore = await f.prisma.organizationDocumentNumber.count();
    const draft = await f.api().post(endpoint + '/preview').send({ templateId: created.id }).expect(201);
    expect(Buffer.isBuffer(draft.body)).toBe(true);
    expect(draft.body.subarray(0, 5).toString()).toBe('%PDF-');
    expect(Math.max(...[...draft.body.toString('latin1').matchAll(/\/Count\s+(\d+)/g)].map(match => Number(match[1])))).toBeGreaterThan(1);
    expect(await f.prisma.organizationDocumentNumber.count()).toBe(countBefore);
    await artifact('phase102-quotation-draft.pdf', draft.body);
    const issued = await f.issue(quote, created.id);
    expect(issued.document.state).toBe('READY');
    const first = await f.api().get(endpoint + '/pdf').expect(200);
    expect(hash(first.body)).toBe(issued.document.sha256);
    await artifact('phase102-quotation-issued.pdf', first.body);
    await update('edit', 4, { name: created.name, configuration: { ...config, primary: '#881122' } });
    await update('publish', 5);
    await update('archive', 6);
    await f.api().post(templates + '/system-default').send({ type: 'QUOTATION', templateId: 'quotation-classic' }).expect(201);
    expect((await f.api().get(templates).query({ type: 'QUOTATION' }).expect(200)).body.data.defaultId).toBe('quotation-classic');
    const historical = await f.api().get(endpoint + '/pdf').expect(200);
    expect(historical.body.equals(first.body)).toBe(true);
    const versions = await f.prisma.documentTemplateVersion.findMany({ where: { templateId: created.id }, orderBy: { version: 'asc' } });
    expect(versions.map(row => row.configuration)).toEqual([config, { ...config, primary: '#881122' }]);
    expect((await f.prisma.commercialDocument.findUniqueOrThrow({ where: { id: issued.document.id } })).templateVersionId).toBe(versions[0].id);
    await f.api(f.stranger.token).get(endpoint + '/pdf').expect(403);
  }, 90000);

  it('retains a stable number across render failure and retry, then materializes old snapshots with explicit provenance', async () => {
    const stored = process.env.SLASH_PDF_CHROME;
    const quote = await f.createQuote({ subject: 'Rendering recovery' });
    process.env.SLASH_PDF_CHROME = 'invalid-relative';
    let issued: Awaited<ReturnType<typeof f.issue>>;
    try { issued = await f.issue(quote); } finally {
      if (stored) process.env.SLASH_PDF_CHROME = stored;
      else delete process.env.SLASH_PDF_CHROME;
    }
    expect(issued.document.state).toBe('FAILED');
    const endpoint = quotes + '/' + quote.id + '/revisions/1/document';
    await f.api().get(endpoint + '/pdf').expect(409);
    const numberCount = await f.prisma.organizationDocumentNumber.count();
    const renderer = f.app.get(CommercialPdfService), docs = f.app.get(IssuedDocumentsService);
    let start!: () => void, release!: (bytes: Buffer<ArrayBuffer>) => void;
    const started = new Promise<void>(resolve => { start = resolve; });
    const pending = new Promise<Buffer<ArrayBuffer>>(resolve => { release = resolve; });
    const spy = jest.spyOn(renderer, 'render').mockImplementationOnce(async () => {
      start();
      return pending;
    });
    const original = docs.render(issued.document.id);
    let retry;
    try {
      await started;
      expect((await docs.render(issued.document.id)).attempts).toBe(2);
      await f.prisma.commercialDocument.update({ where: { id: issued.document.id }, data: { leaseUntil: new Date(0) } });
      retry = (await f.api().post(endpoint + '/render').send({}).expect(201)).body.data;
      expect(retry).toMatchObject({ id: issued.document.id, state: 'READY', attempts: 3 });
    } finally {
      release(Buffer.from('%PDF-stale render'));
      await original;
      spy.mockRestore();
    }
    expect((await docs.render(issued.document.id)).sha256).toBe(retry.sha256);
    expect((await docs.render(issued.document.id)).attempts).toBe(3);
    const pdf = (await f.api().get(endpoint + '/pdf').expect(200)).body;
    expect(hash(pdf)).toBe(retry.sha256);
    expect(await f.prisma.organizationDocumentNumber.count()).toBe(numberCount);
    expect((await f.get(quote.id).expect(200)).body.data.quotation.number).toBe(issued.number);

    const row = await f.prisma.quotationRevision.findFirstOrThrow({ where: { quotationId: quote.id } });
    await f.prisma.commercialDocument.delete({ where: { id: issued.document.id } });
    const old = (await f.api().post(endpoint + '/render').send({ materialize: true, templateId: 'quotation-classic' }).expect(201)).body.data;
    expect(old).toMatchObject({ provenance: 'MATERIALIZED', state: 'READY' });
    expect(old.id).not.toBe(issued.document.id);
    expect((await f.prisma.quotationRevision.findUniqueOrThrow({ where: { id: row.id } })).issuedSnapshot).toEqual(row.issuedSnapshot);
  }, 90000);

  it('preserves an exact quotation reference through proposal revisions, enforces scanned attachments, and verifies email retry and manual WhatsApp', async () => {
    const client = await f.client('Proposal fixture customer', { email: 'proposal@example.invalid', phone: '919123456789' });
    const deal = await f.addDeal(client.id);
    const q = await f.createQuote({ clientId: client.id, dealId: deal.id, subject: 'Linked quote' });
    await f.issue(q);
    const quote = await f.prisma.quotationRevision.findFirstOrThrow({ where: { quotationId: q.id } });
    const draft = { clientId: client.id, dealId: deal.id, quotationRevisionId: quote.id, subject: 'Proposal हिंदी',
      validUntil: referenceDate(), content: [{ type: 'heading', text: 'Deliverables' },
        { type: 'list', values: ['Discovery', 'Verification'] }, { type: 'table', rows: [['Milestone', 'Timing'], ['Launch', 'Day 15']] }],
      templateId: 'proposal-classic' };
    const prop = (await f.api().post(proposals).send(draft).expect(201)).body.data;
    const docBase = proposals + '/' + prop.id;
    await f.api(f.stranger.token).get(docBase).expect(403);
    await f.api().post(proposals).send({ ...draft, clientId: f.quoteClient.id }).expect(400);
    const attach = docBase + '/attachments';
    const original = (await f.api().get(quotes + '/' + q.id + '/revisions/1/document/pdf').expect(200)).body as Buffer;
    f.setScannerEnabled(false);
    await f.api().post(attach).attach('file', original, 'reference.pdf').expect(503);
    f.setScannerEnabled(true);
    f.setScan('INFECTED');
    await f.api().post(attach).attach('file', original, 'reference.pdf').expect(400);
    f.setScan('CLEAN');
    const asset = (await f.api().post(attach).attach('file', original, 'reference.pdf').expect(201)).body.data;
    const first = (await f.api().post(docBase + '/actions/issue').send({ version: 1, revision: 1 }).expect(201)).body.data;
    expect(first.doc.state).toBe('READY');
    expect(first.number).toMatch(/^PPTEST/);
    const body = (await f.api().get(docBase + '/revisions/1/pdf').expect(200)).body as Buffer;
    expect(hash(body)).toBe(first.doc.sha256);
    await artifact('phase102-proposal-issued.pdf', body);
    const sharing = commercial + first.doc.id + '/links';
    await f.grant(f.manager.id, permissions.links, 'ALL', 'DENY');
    await f.api().post(sharing).send({ capabilities: ['view'] }).expect(403);
    await f.grant(f.manager.id, permissions.links);
    const link = await f.link(first.doc.id);
    const token = tokenOf(link.url);
    const viewOnly = tokenOf((await f.link(first.doc.id, ['view'])).url);
    await f.open.post(publicDocs + 'attachment').send({ token: viewOnly, attachment: asset.id }).expect(404);
    const projection = (await f.open.post(publicDocs + 'view').send({ token }).expect(200)).body.data;
    expect(projection.document.quotationReference.number).toBe(quote.issuedSnapshot && (quote.issuedSnapshot as { number: string }).number);
    expect(projection.document.attachments).toEqual([{ id: asset.id, name: 'reference.pdf' }]);
    const downloaded = await f.open.post(publicDocs + 'attachment').send({ token, attachment: asset.id }).expect(200);
    expect(hash(downloaded.body)).toBe(hash(original));
    await f.api().post(sharing + '/' + link.id + '/revoke').send({}).expect(201);
    await f.open.post(publicDocs + 'attachment').send({ token, attachment: asset.id }).expect(404);
    const historicalLink = tokenOf((await f.link(first.doc.id)).url);
    await f.api().post(commercial + first.doc.id + '/links').send({ capabilities: ['view', 'accept'] }).expect(400);

    const mail = jest.spyOn(f.app.get(EmailService), 'sendEmail').mockRejectedValueOnce(new Error('Isolated mail failure'));
    const message = { channel: 'EMAIL', recipient: 'client', subject: 'Proposal from test', message: 'Fixture dispatch', attachPdf: true };
    try {
      const endpoint = commercial + first.doc.id + '/communications';
      await f.grant(f.manager.id, permissions.share, 'ALL', 'DENY');
      await f.api().post(endpoint).send(message).expect(403);
      expect(mail).toHaveBeenCalledTimes(0);
      await f.grant(f.manager.id, permissions.share);
      const failed = (await f.api().post(endpoint).send(message).expect(201)).body.data;
      expect(failed.state).toBe('FAILED');
      const retry = (await f.api().post(endpoint).send({ ...message, retryOfId: failed.id }).expect(201)).body.data;
      expect(retry.state).toBe('SMTP_ACCEPTED');
      const whats = (await f.api().post(endpoint).send({ ...message, channel: 'WHATSAPP', attachPdf: false }).expect(201)).body.data;
      expect(whats.state).toBe('SHARE_PREPARED');
      const url = new URL(whats.whatsapp);
      expect(url.origin).toBe('https://wa.me');
      expect(url.searchParams.get('text')).toBe(whats.message);
      expect(mail).toHaveBeenCalledTimes(2);
      expect((await f.api().get(docBase).expect(200)).body.data.currentRevision.status).toBe('SENT');
    } finally { mail.mockRestore(); }
    const revised = (await f.api().post(docBase + '/actions/revise').send({ version: first.version + 1, revision: 1 }).expect(201)).body.data;
    expect(revised).toMatchObject({ number: first.number, revision: 2, status: 'DRAFT' });
    const replacement = (await f.api().post(docBase + '/actions/issue').send({ version: 1, revision: 2 }).expect(201)).body.data;
    expect(replacement.number).toBe(first.number);
    const history = (await f.api().get(proposals).query({ status: 'SUPERSEDED', search: draft.subject }).expect(200)).body.data;
    expect(history.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: prop.id, revision: 1, status: 'SUPERSEDED' })]));
    await f.open.post(publicDocs + 'view').send({ token: historicalLink }).expect(404);
    expect((await f.api().get(docBase + '/revisions/1/pdf').expect(200)).body.equals(body)).toBe(true);
  }, 120000);
});
