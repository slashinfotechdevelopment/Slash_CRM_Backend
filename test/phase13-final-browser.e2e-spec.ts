import assert from 'node:assert/strict';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import request from 'supertest';
import { serveBrowserBuild } from './e2e/phase88-browser-server';
import { authenticate, browserAction, clickButton, financialErrors, openFinance, selectValue, textVisible } from './phase13-browser-actions';
import { allPaymentPermissions, opsBase, payBase, paymentFixture } from './phase13-fixture';

describe('Phase 13 targeted authenticated Finance browser', () => {
  jest.setTimeout(120000);
  let fx: Awaited<ReturnType<typeof paymentFixture>>;
  let web: Awaited<ReturnType<typeof serveBrowserBuild>>;
  let browser: Browser;
  let manager: Page;
  let approver: Page;
  let errors: string[][] = [];

  beforeAll(async () => {
    fx = await paymentFixture();
    for (const actor of [fx.manager, fx.scoped, fx.admin])
      for (const permission of allPaymentPermissions) await fx.grant(actor.id, permission);
    const build = process.env.SLASH_PHASE88_WEB_BUILD;
    assert.ok(build, 'Missing isolated frontend build');
    await fx.app.listen(0, '127.0.0.1');
    web = await serveBrowserBuild(build, await fx.app.getUrl());
    browser = await puppeteer.launch({
      executablePath: process.env.SLASH_PDF_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
      headless: true, args: ['--no-sandbox'],
    });
    manager = await (await browser.createBrowserContext()).newPage();
    approver = await (await browser.createBrowserContext()).newPage();
    errors = [manager, approver].map(financialErrors);
    for (const [page, actor] of [[manager, fx.manager], [approver, fx.admin]] as const) {
      const { email } = await fx.db.user.findUniqueOrThrow({ where: { id: actor.id }, select: { email: true } });
      await authenticate(page, request(fx.app.getHttpServer()), web.origin, email);
    }
  });
  afterEach(() => { expect(errors.flatMap(entries => entries.splice(0))).toEqual([]); });
  afterAll(async () => {
    await browser?.close();
    await web?.close();
    await fx?.close();
  });

  it('creates and edits a selected-method approval rule, then verifies the stale-review action', async () => {
    const route = '/finance/payment-settings';
    await openFinance(manager, web.origin, route, 'Payment approval rules');
    await clickButton(manager, 'Add approval rule');
    await selectValue(manager, 'Applicable payment methods', 'SELECTED');
    await manager.locator('fieldset label ::-p-text(Cash)').click();
    await manager.locator('fieldset input[type=number][step="0.01"]').fill('100.00');
    const save = () => browserAction(manager, 'payments-ops/policy', 200, () => clickButton(manager, 'Save Payment Policy'), 'PATCH');
    const added = await save();
    expect(added.config.approvalRules).toContainEqual(expect.objectContaining({ minAmount: '100.00', paymentMethodIds: [fx.cashMethod.id] }));
    const api = fx.api(fx.manager.token);
    const cash = (await api.post(payBase, {
      idempotencyKey: 'browser-final-cash', clientId: fx.client.id, kind: 'INVOICE_PAYMENT', amount: '100.00',
      paymentMethodId: fx.cashMethod.id, effectiveDate: fx.today,
    }).expect(201)).body.data;
    await api.post(payBase + cash.id + '/actions/submit', { version: cash.version }).expect(200);
    await openFinance(manager, web.origin, route, 'Payment approval rules');
    await manager.locator('fieldset input[type=number][max="5"]').fill('2');
    const edited = await save();
    expect(edited.config.approvalRules).toContainEqual(expect.objectContaining({ minApprovals: 2, paymentMethodIds: [fx.cashMethod.id] }));
    await openFinance(manager, web.origin, '/finance/payments/' + cash.id, 'Review must restart');
    const restarted = await browserAction(manager, 'payments/' + cash.id + '/actions/submit', 200, () => clickButton(manager, 'Restart review'));
    expect(restarted.status).toBe('PENDING_VERIFICATION');
  });

  it('shows the cleared-cheque hold and completes independent reversal review', async () => {
    const api = fx.api(fx.manager.token);
    const cheque = (await api.post(payBase, {
      idempotencyKey: 'browser-final-cheque', clientId: fx.client.id, kind: 'INVOICE_PAYMENT', amount: '170.00',
      paymentMethodId: fx.chequeMethod.id, bankAccountId: fx.bankAccount.id, referenceNumber: 'FINAL-CHQ-BROWSER',
      chequeDate: fx.today, chequeBank: 'SBI', effectiveDate: fx.today,
    }).expect(201)).body.data;
    const act = (token: string, action: string, version: number) =>
      fx.api(token).post(payBase + cheque.id + '/actions/' + action, { version }).expect(200);
    const sub = (await act(fx.manager.token, 'submit', cheque.version)).body.data;
    const ver = (await act(fx.scoped.token, 'verify', sub.version)).body.data;
    const approved = (await act(fx.admin.token, 'approve', ver.version)).body.data;
    const pending = (await act(fx.manager.token, 'confirm', approved.version)).body.data;
    await act(fx.scoped.token, 'clear_cheque', pending.version);

    const route = '/finance/payments/' + cheque.id;
    await openFinance(manager, web.origin, route, 'Bank-reported cheque bounce reason');
    await manager.locator('label').filter(el => el.textContent?.includes('Bank-reported cheque bounce reason') ?? false)
      .map(el => el.querySelector('input')!).fill('Returned by the clearing bank');
    const held = await browserAction(manager, 'payments/' + cheque.id + '/actions/bounce_cheque', 200,
      () => clickButton(manager, 'Record cheque bounce'));
    await textVisible(manager, 'Cheque funds are on hold');
    expect(await manager.evaluate(() => [...document.querySelectorAll('button')]
      .some(button => ['Approve reversal', 'Initiate refund', 'Initiate reversal'].includes(button.textContent?.trim() ?? '')))).toBe(false);

    await openFinance(approver, web.origin, route, 'Approve reversal');
    const reversalId = held.reversals[0].id;
    await browserAction(approver, 'payments-ops/reversals/' + reversalId + '/decision/approve', 200,
      () => clickButton(approver, 'Approve reversal'));
    await browserAction(approver, 'payments-ops/reversals/' + reversalId + '/confirm', 200,
      () => clickButton(approver, 'Confirm reversal'));
    await textVisible(approver, 'Status: Bounced');
    const report = (await api.get(opsBase + 'reports/statement/' + fx.client.id).expect(200)).body.data;
    expect(report.pendingChequeReversalExposure).toBe('0.00');
  });
});
