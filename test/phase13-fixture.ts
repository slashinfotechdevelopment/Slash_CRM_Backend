import request from 'supertest';
import { billingFixture } from './phase12-fixture';
import { item } from './quotation-fixture';

export const payBase = '/api/payments/';
export const opsBase = '/api/payments-ops/';
export const pubPayBase = '/api/public/documents/billing/';

export const allPaymentPermissions = [
  'clients.view',
  'payments.view', 'payments.record', 'payments.verify', 'payments.approve', 'payments.confirm',
  'payments.allocate', 'payments.refund', 'payments.reverse', 'payments.reconcile',
  'payments.disburse_stipend', 'payments.periods', 'payments.reports', 'payments.export',
  'payments.remind', 'payments.configure', 'payments.override_restriction',
];

export async function paymentFixture() {
  const f = await billingFixture();
  const db = f.prisma;
  try {
    const ensureMethod = async (code: string, name: string, kind: string) => {
      const existing = await db.paymentMethod.findFirst({ where: { code } });
      if (existing) return db.paymentMethod.update({ where: { id: existing.id }, data: { status: 'ACTIVE' } });
      return db.paymentMethod.create({ data: { code, name, kind, status: 'ACTIVE' } });
    };

    const [cashMethod, upiMethod, bankMethod, chequeMethod] = await Promise.all([
      ensureMethod('CASH', 'Cash', 'CASH'),
      ensureMethod('UPI', 'UPI / QR', 'UPI'),
      ensureMethod('NEFT', 'Bank Transfer (NEFT/RTGS)', 'BANK_TRANSFER'),
      ensureMethod('CHEQUE', 'Cheque', 'CHEQUE'),
    ]);

    for (const [documentType, prefix] of [['PAYMENT_RECEIPT', 'PR'], ['RECEIPT_VOUCHER', 'RV'], ['REFUND_VOUCHER', 'RFV']] as const) {
      await db.organizationDocumentNumbering.upsert({
        where: { documentType },
        create: { documentType, prefix, padding: 4, separator: '/', yearFormat: 'SHORT_RANGE', resetPolicy: 'FINANCIAL_YEAR' },
        update: {},
      });
    }

    const bankAccount = await db.organizationBankAccount.create({
      data: {
        bank: 'HDFC Bank',
        branch: 'Koramangala',
        accountLastFour: '4321',
        holder: 'Slash Infotech Pvt Ltd',
        ifsc: 'HDFC0001234',
        accountSecret: 'enc-secret-4321',
        status: 'ACTIVE',
      },
    });

    const api = (token: string) => ({
      get: (url: string) => request(f.app.getHttpServer()).get(url).set('Authorization', 'Bearer ' + token),
      post: (url: string, body: object = {}) => request(f.app.getHttpServer()).post(url).set('Authorization', 'Bearer ' + token).send(body),
      patch: (url: string, body: object = {}) => request(f.app.getHttpServer()).patch(url).set('Authorization', 'Bearer ' + token).send(body),
      put: (url: string, body: object = {}) => request(f.app.getHttpServer()).put(url).set('Authorization', 'Bearer ' + token).send(body),
    });

    async function issueInvoiceForAgreement(lineId: string, amount: string) {
      const draft = await api(f.manager.token).post('/api/billing/documents', f.input(lineId, amount, { dueOn: '2026-12-15' })).expect(201);
      const inv = draft.body.data;
      const app = await f.approve(inv);
      const iss = await f.action(inv.id, 'issue', app.version, f.manager.token).expect(200);
      return iss.body.data;
    }

    const acceptedLarge = (rate = '5000', advance = '20') => f.acceptQuote({
      advance: { mode: 'FIXED', value: advance },
      items: [item('billable', { description: 'Taxable service', sacHsn: '998314', pricing: 'FIXED', quantity: '1', rate, taxCodeId: f.tax.id, taxMode: 'EXCLUSIVE' })],
    });

    return {
      ...f,
      acceptedLarge,
      db,
      client: f.quoteClient,
      close: () => f.app.close(),
      admin: f.stranger,
      cashMethod,
      upiMethod,
      bankMethod,
      chequeMethod,
      bankAccount,
      api,
      issueInvoiceForAgreement,
    };
  } catch (err) {
    await f.app.close();
    throw err;
  }
}
