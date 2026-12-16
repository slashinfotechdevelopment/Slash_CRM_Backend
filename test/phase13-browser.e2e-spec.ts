import { optionalPaymentCase, withOptionalPaymentPolicy } from './phase13-optional-policy';
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer, { type Browser, type BrowserContext, type Page } from 'puppeteer-core';
import request from 'supertest';
import { serveBrowserBuild } from './e2e/phase88-browser-server';
import { authenticate, browserAction, clickButton, financialErrors, openFinance, selectValue, textVisible } from './phase13-browser-actions';
import { allPaymentPermissions, opsBase, payBase, paymentFixture } from './phase13-fixture';

describe('Phase 13 authenticated Finance browser workflows', () => {
  jest.setTimeout(120000);
  let fx: Awaited<ReturnType<typeof paymentFixture>>;
  let web: Awaited<ReturnType<typeof serveBrowserBuild>>;
  let browser: Browser;
  let manager: Page;
  let verifier: Page;
  let approver: Page;
  let pub: Page;
  let contexts: BrowserContext[];
  let errors: string[][];
  let invoice: { id: string; number: string };
  let agreementId: string;
  let paymentId: string;
  const managerRoute = (id: string) => '/finance/payments/' + id;
  const paymentHeading = 'Balances & instrument details';
  const open = (page: Page, route: string, content: string) => openFinance(page, web.origin, route, content);

  beforeAll(async () => {
    fx = await paymentFixture();
    for (const actor of [fx.manager, fx.scoped, fx.admin]) {
      for (const perm of allPaymentPermissions) await fx.grant(actor.id, perm);
    }
    const buildDir = process.env.SLASH_PHASE88_WEB_BUILD;
    assert.ok(buildDir && existsSync(join(buildDir, 'index.html')), 'Missing isolated frontend build');
    await fx.app.listen(0, '127.0.0.1');
    web = await serveBrowserBuild(buildDir, await fx.app.getUrl());
    const chrome = process.env.SLASH_PDF_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
    browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });
    contexts = await Promise.all(Array.from({ length: 4 }, () => browser.createBrowserContext()));
    [manager, verifier, approver, pub] = await Promise.all(contexts.map(context => context.newPage()));
    errors = [manager, verifier, approver, pub].map(financialErrors);
    for (const [page, actor] of [[manager, fx.manager], [verifier, fx.scoped], [approver, fx.admin]] as const) {
      const user = await fx.db.user.findUniqueOrThrow({ where: { id: actor.id }, select: { email: true } });
      await authenticate(page, request(fx.app.getHttpServer()), web.origin, user.email);
    }
    const { acceptance } = await fx.acceptedLarge();
    const agreement = (await fx.register('QUOTATION', acceptance.id).expect(201)).body.data;
    agreementId = agreement.id;
    invoice = await fx.issueInvoiceForAgreement(agreement.lines[0].id, '1180.00');
  });

  afterEach(() => { expect(errors?.flatMap(entries => entries.splice(0)) ?? []).toEqual([]); });

  afterAll(async () => {
    await Promise.all((contexts ?? []).map(context => context.close()));
    await browser?.close();
    await web?.close();
    await fx?.close();
  });

  async function recordPayment(amount: string, reference: string, advance = false, fromInvoice?: string) {
    const route = fromInvoice ? '/finance/documents/' + fromInvoice : '/finance/payments';
    await open(manager, route, fromInvoice ? 'Collections, Outstanding & Checkout' : 'Centralized Payment Ledger');
    if (fromInvoice) await manager.locator('a[href^="/finance/payments?"]').click();
    else await clickButton(manager, 'Record payment');
    await textVisible(manager, 'Record manual payment or service advance');
    await selectValue(manager, 'Client', fx.client.id);
    await selectValue(manager, 'Payment method', fx.bankMethod.id);
    await selectValue(manager, 'Organization bank account', fx.bankAccount.id);
    await manager.locator('form input[name="amount"]').fill(amount);
    await manager.locator('input[name="referenceNumber"]').fill(reference);
    if (advance) {
      await selectValue(manager, 'Receipt type', 'ADVANCE_RECEIPT');
      await selectValue(manager, 'Linked agreement', agreementId);
      await manager.locator('input[name="placeOfSupply"]').fill('29');
    }
    const row = await browserAction(manager, 'payments', 201, () => clickButton(manager, 'Save Draft Payment'));
    const url = managerRoute(row.id);
    await manager.waitForFunction(path => location.pathname === path, {}, url);
    await browserAction(manager, 'payments/' + row.id + '/actions/submit', 200, () => clickButton(manager, 'Submit for verification'));
    await open(verifier, url, paymentHeading);
    await browserAction(verifier, 'payments/' + row.id + '/actions/verify', 200, () => clickButton(verifier, 'Verify evidence'));
    await open(approver, url, paymentHeading);
    await browserAction(approver, 'payments/' + row.id + '/actions/approve', 200, () => clickButton(approver, 'Approve'));
    await open(manager, url, paymentHeading);
    await browserAction(manager, 'payments/' + row.id + '/actions/confirm', 200, () => clickButton(manager, 'Confirm Payment & Issue Receipt'));
    return row.id as string;
  }

  async function allocate(id: string, destination: string, amount: string) {
    await selectValue(manager, 'Target invoice', destination);
    await manager.locator('form:has(input[name="reason"]):has(select) input[name="amount"]').fill(amount);
    return browserAction(manager, 'payments/' + id + '/allocate', 200, () => clickButton(manager, 'Allocate to invoice'));
  }

  it('records a partial invoice payment, completes independent approval, renders a receipt and checks outstanding', async () => {
    paymentId = await recordPayment('400.00', 'BROWSER-PARTIAL-400', false, invoice.id);
    await allocate(paymentId, invoice.id, '400.00');
    const receipt = await fx.db.paymentReceipt.findFirstOrThrow({ where: { paymentId, kind: 'PAYMENT_RECEIPT' } });
    await browserAction(manager, 'payments-ops/receipts/' + receipt.id + '/render', 201, () => clickButton(manager, 'Render PDF'));
    expect((await fx.db.receiptPdf.findUniqueOrThrow({ where: { receiptId: receipt.id } })).state).toBe('READY');
    await open(manager, '/finance/documents/' + invoice.id, 'Collections, Outstanding & Checkout');
    await textVisible(manager, '₹780.00');
  });

  it('records a taxable advance, applies it to an invoice and loads a Client statement', async () => {
    const id = await recordPayment('118.00', 'BROWSER-ADVANCE-118', true);
    await textVisible(manager, 'GST on service advance');
    const result = await allocate(id, invoice.id, '118.00');
    expect(result.allocations[0].gstAdjustmentSnapshot.taxAdjusted).toBe('18.00');
    await open(manager, '/finance/documents/' + invoice.id, 'Collections, Outstanding & Checkout');
    await textVisible(manager, 'GST adjusted from advances');
    expect((await fx.api(fx.manager.token).get(payBase + 'invoices/' + invoice.id + '/summary').expect(200)).body.data.gst)
      .toEqual({ invoiceTax: '180.00', advanceTaxAdjusted: '18.00', remainingInvoiceTax: '162.00' });
    expect(await fx.db.paymentReceipt.count({ where: { paymentId: id, kind: 'RECEIPT_VOUCHER' } })).toBe(1);
    await open(manager, '/finance/statements', 'Customer Financial Statement');
    const statement = await browserAction(manager, 'payments-ops/reports/statement/' + fx.client.id, 200,
      () => selectValue(manager, 'Client', fx.client.id), 'GET');
    expect(statement.entries).toEqual(expect.arrayContaining([expect.objectContaining({ entryType: 'ADVANCE_RECEIPT', credit: '118.00' })]));
    await textVisible(manager, 'Opening Balance');
  });

  optionalPaymentCase('executes failed and successful public demo attempts with zero ledger impact', async () => {
    await withOptionalPaymentPolicy(fx.db, async () => {
      const policy = (await fx.api(fx.manager.token).get(opsBase + 'policy').expect(200)).body.data;
      await fx.api(fx.manager.token).patch(opsBase + 'policy', { version: policy.version, gateway: { simulationEnabled: true } }).expect(200);
      const demo = (await fx.api(fx.manager.token).post(opsBase + 'gateway/demo-intent', { idempotencyKey: 'browser-demo', invoiceId: invoice.id, amount: '15.00' }).expect(201)).body.data;
      const state = async () => Promise.all([fx.db.paymentRecord.count(), fx.db.paymentReceipt.count(), fx.db.paymentAllocation.count(), fx.db.paymentRefund.count(), fx.db.bankReconciliationMatch.count(), fx.db.stipendDisbursement.count()]);
      const before = await state();
      await open(pub, new URL(demo.checkoutUrl).pathname, 'Simulate Failure');
      const invoke = (label: string) => browserAction(pub, 'public/documents/billing/checkout/simulate', 200, () => clickButton(pub, label));
      expect((await invoke('Simulate Failure')).status).toBe('FAILED_SIMULATED');
      expect((await invoke('Simulate Success')).status).toBe('SUCCEEDED_SIMULATED');
      await textVisible(pub, 'Attempt #2');
      expect(await state()).toEqual(before);
    });
  });

  it('issues a rounded-invoice Credit Note, disburses a released-credit refund and reconciles it', async () => {
    const policy = (await fx.api(fx.manager.token).get('/api/billing/approvals/policy').expect(200)).body.data;
    await fx.api(fx.manager.token).put('/api/billing/approvals/policy', { ...policy, rounding: 'RUPEE' }).expect(200);
    const { acceptance } = await fx.acceptedLarge();
    const agreement = (await fx.register('QUOTATION', acceptance.id).expect(201)).body.data;
    const original = await fx.issueInvoiceForAgreement(agreement.lines[0].id, '100.50');
    expect(original.financial.rounding).toBe('0.50');
    const id = await recordPayment('101.00', 'BROWSER-ROUND-101', false, original.id);
    await allocate(id, original.id, '101.00');
    await open(manager, '/finance/documents/' + original.id, 'Invoice lines');
    await clickButton(manager, 'Create Credit Note');
    await selectValue(manager, 'Credit tax treatment', 'COMMERCIAL_ONLY');
    await manager.locator('textarea[name="reason"]').fill('Browser commercial credit');
    await manager.locator('input[placeholder="Amount to credit"]').fill('10.05');
    const credit = await browserAction(manager, 'billing/documents/' + original.id + '/credits', 201, () => clickButton(manager, 'Save Credit Note draft'));
    expect(credit.financial.rounding).toBe('0.05');
    await creditAction(manager, credit.id, 'Submit', 'submit');
    await creditAction(verifier, credit.id, 'Approve', 'approve');
    await creditAction(manager, credit.id, 'Issue', 'issue');
    await open(manager, managerRoute(id), paymentHeading);
    await manager.locator('input[placeholder="0.00"]').fill('10.00');
    await manager.locator('input[placeholder="Reason"][name="reason"]').fill('Browser refund of released credit');
    const refund = await browserAction(manager, 'payments-ops/payments/' + id + '/refunds', 201, () => clickButton(manager, 'Initiate refund'));
    await open(approver, managerRoute(id), paymentHeading);
    await browserAction(approver, 'payments-ops/refunds/' + refund.id + '/decision/approve', 200, () => clickButton(approver, 'Approve'));
    await open(manager, managerRoute(id), paymentHeading);
    await manager.locator('input[placeholder="Payout UTR/ref"]').fill('BROWSER-RFD-10');
    await browserAction(manager, 'payments-ops/refunds/' + refund.id + '/disburse', 200, () => clickButton(manager, 'Confirm disbursement'));
    await importAndMatch('BROWSER-RFD-10', '', '10.00');
    expect((await fx.db.paymentRefund.findUniqueOrThrow({ where: { id: refund.id } })).status).toBe('DISBURSED');
  });

  async function creditAction(page: Page, id: string, label: string, event: string) {
    await open(page, '/finance/documents/' + id, 'Invoice lines');
    await clickButton(page, label);
    await browserAction(page, 'billing/documents/' + id + '/actions/' + event, 200, () => clickButton(page, 'Confirm ' + event));
  }

  it('submits and approves partial stipend payouts through full settlement', async () => {
    const stipend = await browserStipend(fx);
    for (const amount of ['600.00', '1400.00']) {
      await open(manager, '/finance/stipend-disbursements', 'Stipend disbursement register');
      await selectValue(manager, 'Approved stipend obligation', stipend.id);
      await selectValue(manager, 'Payout method', fx.cashMethod.id);
      await manager.locator('input[name="amount"]').fill(amount);
      const payout = await browserAction(manager, 'payments-ops/stipends/disbursements', 201, () => clickButton(manager, 'Submit for approval'));
      await open(verifier, '/finance/stipend-disbursements', 'Stipend disbursement register');
      await browserAction(verifier, 'payments-ops/stipends/disbursements/' + payout.id + '/approve', 200,
        () => clickButton(verifier, 'Approve', 'Browser Intern'));
      await open(manager, '/finance/stipend-disbursements', 'Stipend disbursement register');
      await browserAction(manager, 'payments-ops/stipends/disbursements/' + payout.id + '/confirm', 200,
        () => clickButton(manager, 'Confirm Payout', 'Browser Intern'));
    }
    const paid = await fx.db.stipendDisbursement.aggregate({ where: { stipendId: stipend.id, status: 'DISBURSED' }, _sum: { amount: true } });
    expect(paid._sum.amount?.toFixed(2)).toBe('2000.00');
  });

  async function importAndMatch(reference: string, credit: string, debit: string) {
    await open(manager, '/finance/reconciliation', 'Bank Statement Reconciliation');
    const path = join(process.env.SLASH_E2E_RUN_ROOT!, reference + '.csv');
    writeFileSync(path, ['Date,Description,Reference,Credit,Debit', [fx.today, reference, reference, credit, debit].join(',')].join('\n'));
    await selectValue(manager, 'Organization bank account', fx.bankAccount.id);
    const input = await manager.waitForSelector('input[type="file"]');
    assert.ok(input);
    await input.uploadFile(path);
    await browserAction(manager, 'payments-ops/reconciliation/preview', 201, () => clickButton(manager, 'Preview rows'));
    const imported = await browserAction(manager, 'payments-ops/reconciliation/import', 201, () => clickButton(manager, 'Import 1 rows'));
    await open(manager, '/finance/reconciliation', reference);
    const matches = await browserAction(manager, 'payments-ops/reconciliation/match', 201, () => clickButton(manager, 'Confirm match', reference));
    expect(matches[0].status).toBe('CONFIRMED');
    const line = await fx.db.bankStatementLine.findUniqueOrThrow({ where: { id: imported.lines[0].id } });
    expect(line.status).toBe('RECONCILED');
  }

  it('imports and matches a bank statement, then closes and reopens an isolated period', async () => {
    await importAndMatch('BROWSER-PARTIAL-400', '400.00', '');
    const period = (await fx.api(fx.manager.token).post(opsBase + 'periods', {
      code: 'BRWF2032', fiscalYear: 2032, periodMonth: 1, startsOn: '2032-01-01', endsOn: '2032-01-31',
    }).expect(201)).body.data;
    await open(manager, '/finance/periods', 'Financial Period Locking & Controls');
    const base = 'payments-ops/periods/' + period.id;
    await browserAction(manager, base + '/close', 201, () => clickButton(manager, 'Close period', 'BRWF2032'));
    await manager.locator('tr:has(button) input[placeholder="Audited reopen reason"]').fill('Browser audited reopening');
    await browserAction(manager, base + '/reopen', 201, () => clickButton(manager, 'Reopen', 'BRWF2032'));
    expect((await fx.db.financialPeriod.findUniqueOrThrow({ where: { id: period.id } })).status).toBe('OPEN');
  });
});

async function browserStipend(fx: Awaited<ReturnType<typeof paymentFixture>>) {
  const plan = await fx.db.offeringPlan.create({
    data: { code: 'BR-STIP-01', offeringId: fx.internship.id, title: 'Browser Stipend', status: 'ACTIVE', durationValue: 4,
      durationUnit: 'WEEK', mode: 'HYBRID', currency: 'INR', financialType: 'STIPEND_BASED', stipendAmount: '2000.00', stipendFrequency: 'MONTHLY', createdById: fx.manager.id },
  });
  const batch = await fx.createBatch({ kind: 'INTERNSHIP', offeringId: fx.internship.id, planId: plan.id, attendanceBasis: 'DAILY' });
  const participant = await fx.profile(batch.id, 'Browser Intern');
  const enrollment = await fx.db.trainingEnrollment.create({
    data: { operationKey: 'br-enr-01', requestHash: 'b'.repeat(64), participantId: participant.id, clientId: fx.client.id, source: 'DIRECT', financialType: 'STIPEND_BASED',
      currency: 'INR', net: '0.00', tax: '0.00', total: '0.00', stipendAmount: '2000.00', stipendFrequency: 'MONTHLY', stipendConditions: '80% attendance',
      agreement: { provenance: 'BROWSER_FIXTURE' }, startsOn: new Date('2026-12-01'), endsOn: new Date('2026-12-31'), createdById: fx.manager.id,
      placements: { create: { batchId: batch.id, startsOn: new Date('2026-12-01'), activeSlot: 1 } } },
  });
  return fx.db.trainingStipend.create({ data: { enrollmentId: enrollment.id, periodStart: new Date('2026-12-01'), periodEnd: new Date('2026-12-31'),
    currency: 'INR', amount: '2000.00', status: 'APPROVED', approvedById: fx.admin.id } });
}

