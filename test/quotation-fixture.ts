import { randomUUID } from 'node:crypto';
import { dealFixture } from './deal-fixture';
import { quotationPermissions } from '../src/modules/quotations/constants/quotation-permissions.constants';
import { previewDay } from '../src/modules/settings/documents/services/document-numbering.service';

export const quotes = '/api/quotations';
export const rules = '/api/settings/quotation-approval-rules';

export function item(key: string, fields: Record<string, unknown> = {}) {
  return { key, source: 'CUSTOM', pricing: 'FIXED', description: key, unit: 'item', quantity: '1',
    rate: '100', taxMode: 'NONE', ...fields };
}

export async function quotationFixture() {
  const f = await dealFixture();
  try {
    for (const code of Object.values(quotationPermissions)) await f.grant(f.manager.id, code);
    const client = await f.client('Quotation ' + randomUUID().slice(0, 8));
    const doc = await f.prisma.organizationDocumentPreference.findUnique({ where: { kind: 'QUOTATION' } });
    if (doc) await f.prisma.organizationDocumentPreference.update({ where: { kind: 'QUOTATION' },
      data: { advanceMode: 'NONE', advanceValue: null, paymentTermsId: null } });
    await f.prisma.organizationProfile.upsert({ where: { id: 1 },
      update: { supplierState: '29', gstin: '29ABCDE1234F1Z5' },
      create: { id: 1, supplierState: '29', gstin: '29ABCDE1234F1Z5' } });
    const taxCode = async (rate: string, half: string, classification = 'TAXABLE') => f.prisma.organizationTaxCode.create({
      data: { code: 'QT-' + randomUUID().slice(0, 8), name: 'Quotation tax ' + classification,
        classification, versions: { create: { effectiveFrom: new Date('2020-01-01T00:00:00Z'),
          cgst: half, sgst: half, igst: rate, reference: 'Phase 10.1 isolated tax test', status: 'PUBLISHED' } } },
    });
    const draft = (fields: Record<string, unknown> = {}) => ({ clientId: client.id, departmentId: f.departmentId,
      subject: 'Phase 10.1 draft', quotationDate: previewDay(undefined), validityDays: 30, currency: 'INR',
      advance: { mode: 'NONE', value: null }, finalPayment: { kind: 'COMPLETION', date: null, termsId: null },
      items: [item('Base service')].map(row => ({ ...row, key: 'base' })), ...fields });
    const createQuote = async (fields: Record<string, unknown> = {}) =>
      (await f.api().post(quotes).send(draft(fields)).expect(201)).body.data as { id: string; revision: number; version: number };
    const get = (id: string) => f.api().get(quotes + '/' + id);
    const action = (id: string, state: string, version: number, revision = 1, token?: string, reason?: string) =>
      f.api(token).post(quotes + '/' + id + '/actions/' + state).send({ version, revision, ...(reason ? { reason } : {}) });
    const configureNumbering = async () => f.prisma.organizationDocumentNumbering.upsert({
      where: { documentType: 'QUOTATION' },
      create: { documentType: 'QUOTATION', prefix: 'QTTEST', separator: '/', padding: 4,
        yearFormat: 'SHORT_RANGE', resetPolicy: 'FINANCIAL_YEAR' }, update: {},
    });
    return { ...f, quoteClient: client, taxCode, draftQuote: draft, createQuote, get, action, configureNumbering };
  } catch (error) {
    await f.app.close();
    throw error;
  }
}
