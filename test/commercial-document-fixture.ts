import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import request from 'supertest';
import { commercialPermissions } from '../src/modules/commercial-documents/constants/document-permissions.constants';
import { quotationFixture } from './quotation-fixture';

export const templates = '/api/document-templates';
export const proposals = '/api/proposals';
export const commercial = '/api/commercial-documents/';
export const publicDocs = '/api/public/documents/';
export const tokenOf = (url: string) => new URL(url).hash.slice(1);

export async function commercialFixture() {
  const f = await quotationFixture();
  try {
    for (const code of Object.values(commercialPermissions)) await f.grant(f.manager.id, code);
    await f.configureNumbering();
    await f.prisma.organizationDocumentNumbering.upsert({ where: { documentType: 'PROPOSAL' },
      create: { documentType: 'PROPOSAL', prefix: 'PPTEST', separator: '/', padding: 4,
        yearFormat: 'SHORT_RANGE', resetPolicy: 'FINANCIAL_YEAR' }, update: {} });
    const open = request(f.app.getHttpServer());
    process.env.SLASH_PUBLIC_DOCUMENT_ORIGIN = 'http://127.0.0.1:4999';
    const link = async (doc: string, capabilities = ['view', 'download']) =>
      (await f.api().post(commercial + doc + '/links').send({ capabilities }).expect(201)).body.data as { id: string; url: string };
    const issue = async (quote: { id: string; version: number }, templateId?: string) =>
      (await f.api().post('/api/quotations/' + quote.id + '/actions/issue').send({ revision: 1, version: quote.version, templateId })
        .expect(200)).body.data as { number: string; version: number; document: { id: string; sha256: string; state: string } };
    return { ...f, open, link, issue };
  } catch (error) { await f.app.close(); throw error; }
}

export function consent(configurationHash: string, optionalKeys: string[] = []) {
  return { configurationHash, optionalKeys, name: 'Isolated Customer', designation: 'Project manager',
    termsAgree: true, amountAgree: true, paymentAgree: true, idempotencyKey: randomUUID() };
}

export async function artifact(name: string, pdf: Buffer) {
  if (process.env.SLASH_E2E_RUN_ROOT) await writeFile(join(process.env.SLASH_E2E_RUN_ROOT, name), pdf);
}
