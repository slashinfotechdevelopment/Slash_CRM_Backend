import { randomUUID } from 'node:crypto';
import { billing as basePermissions } from './phase12-permissions';
import { previewDay } from '../src/modules/settings/documents/services/document-numbering.service';
import { consent, publicDocs, tokenOf } from './commercial-document-fixture';
import { projects } from './execution-fixture';
import { trainingFixture } from './phase112-fixture';
import { item } from './quotation-fixture';

export const billing = '/api/billing/';
export const docs = billing + 'documents/';

export async function billingFixture() {
  const f = await trainingFixture();
  try {
    for (const grant of basePermissions) await f.grant(f.manager.id, grant);
    for (const grant of ['billing.view', 'billing.approve', 'billing.approve_hours', 'clients.view'])
      await f.grant(f.scoped.id, grant);
    const seller = await f.prisma.organizationProfile.update({ where: { id: 1 }, data: {
      legalName: 'Isolated Billing Seller Pvt Ltd', displayName: 'Isolated Billing Seller', authorizedContact: 'Billing Signatory',
      addresses: { upsert: { where: { kind: 'REGISTERED' },
        create: { kind: 'REGISTERED', line1: 'Fixture street', city: 'Bengaluru', region: 'Karnataka', postalCode: '560001', country: 'IN' },
        update: { country: 'IN' } } },
      finance: { upsert: { create: { currency: 'INR' }, update: { currency: 'INR', defaultBankId: null } } },
    } });
    await f.prisma.client.update({ where: { id: f.quoteClient.id }, data: { gstin: '29ABCDE' + String(Math.floor(Math.random() * 10000)).padStart(4, '0') + 'F2Z4' } });
    const address = await f.prisma.clientAddress.create({ data: { clientId: f.quoteClient.id, label: 'Fixture billing',
      line1: 'Fixture road', city: 'Bengaluru', state: 'Karnataka', postalCode: '560001', country: 'India',
      billing: true, defaultBilling: true, createdById: f.manager.id } });
    await f.prisma.organizationDocumentPreference.updateMany({ where: { kind: 'INVOICE' }, data: { bankAccountId: null } });
    const tax = await f.taxCode('18', '9');
    for (const [documentType, prefix] of [['INVOICE', 'B12'], ['CREDIT_NOTE', 'C12'],
      ['ADVANCE_REQUEST', 'A12'], ['PROFORMA_INVOICE', 'P12'], ['DEBIT_NOTE', 'D12']] as const)
      await f.prisma.organizationDocumentNumbering.upsert({ where: { documentType },
        create: { documentType, prefix, padding: 4, separator: '/', yearFormat: 'SHORT_RANGE', resetPolicy: 'FINANCIAL_YEAR' }, update: {} });
    const current = await f.prisma.$queryRaw<{ version: number }[]>`SELECT version FROM billing_policy WHERE id = 1`;
    const response = await f.api().put(billing + 'approvals/policy').send({ version: current[0].version, eInvoice: 'NOT_REQUIRED',
      eligibilityEvidence: 'Isolated statutory issuance fixture only', rounding: 'PAISE', rules: [] });
    if (response.status !== 200) throw new Error('Billing fixture policy returned ' + response.status + ' ' + JSON.stringify(response.body));
    const acceptQuote = async (fields: Record<string, unknown>) => {
      const quote = await f.createQuote({ placeState: '29', addressId: address.id, ...fields });
      const issued = await f.issue(quote);
      const token = tokenOf((await f.link(issued.document.id, ['view', 'accept'])).url);
      const selection = (await f.open.post(publicDocs + 'selection').send({ token, optionalKeys: [] }).expect(200)).body.data;
      await f.open.post(publicDocs + 'accept').send({ token, ...consent(selection.configurationHash) }).expect(200);
      const acceptance = await f.prisma.quotationAcceptance.findUniqueOrThrow({ where: { quotationId: quote.id } });
      return { acceptance, quote };
    };
    const accepted = (hourly = false, advance = '20') => acceptQuote({ advance: { mode: 'FIXED', value: advance },
      items: [item('billable', { description: hourly ? 'Hourly service' : 'Taxable service', sacHsn: '998314',
        pricing: hourly ? 'HOURLY' : 'FIXED', quantity: hourly ? '4' : '1', rate: '100', taxCodeId: tax.id, taxMode: 'EXCLUSIVE' })] });
    const register = (source: string, id: string) => f.api().post(billing + 'agreements').send({ source, id });
    const project = async (acceptanceId: string) => (await f.api().post(projects).send(f.projectInput({
      source: { type: 'ACCEPTED_QUOTATION', acceptanceId, lineKeys: ['billable'] },
    })).expect(201)).body.data;
    const input = (lineId: string, total: string, options: Record<string, unknown> = {}) => ({
      key: randomUUID(), clientId: f.quoteClient.id, currency: 'INR', kind: 'INVOICE', method: 'FULL',
      place: '29', addressId: address.id, allocations: [{ lineId, total }], ...options,
    });
    const action = (id: string, name: string, version: number, token?: string) =>
      f.api(token).post(docs + id + '/actions/' + name).send({ version, ...(name === 'issue' ? { issuance: { supplyOn: previewDay(undefined), evidence: 'Isolated ordinary service issuance' } } : {}) });
    const approve = async (row: { id: string; version: number }) => {
      const submitted = (await action(row.id, 'submit', row.version).expect(200)).body.data;
      return (await action(row.id, 'approve', submitted.version, f.scoped.token).expect(200)).body.data;
    };
    return { ...f, accepted, acceptQuote, project, register, input, action, approve, address, seller, tax, today: previewDay(undefined) };
  } catch (error) { await f.app.close(); throw error; }
}
