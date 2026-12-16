import { optionalPaymentCase, withOptionalPaymentPolicy } from './phase13-optional-policy';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { createTaskTestUser } from './e2e/session-fixtures';
import { allPaymentPermissions, opsBase, payBase, paymentFixture, pubPayBase } from './phase13-fixture';

describe('Phase 13 QA Confirmed Defects Regression Suite (e2e)', () => {
  jest.setTimeout(120000);
  let fx: Awaited<ReturnType<typeof paymentFixture>>;
  const csvFile = (ref: string, amt: string) => Buffer.from(`Date,Description,Reference,Credit,Debit\n2026-12-05,Settlement ${ref},${ref},${amt},\n`);

  async function confirmPayment(token: string, p: { id: string; version: number }, action = 'confirm', body: object = {}) {
    const sub = (await fx.api(token).post(`${payBase}${p.id}/actions/submit`, { version: p.version }).expect(200)).body.data;
    const ver = (await fx.api(fx.scoped.token).post(`${payBase}${p.id}/actions/verify`, { version: sub.version }).expect(200)).body.data;
    const app = (await fx.api(fx.admin.token).post(`${payBase}${p.id}/actions/approve`, { version: ver.version }).expect(200)).body.data;
    return (await fx.api(token).post(`${payBase}${p.id}/actions/${action}`, { version: app.version, ...body }).expect(200)).body.data;
  }

  beforeAll(async () => {
    fx = await paymentFixture();
    for (const perm of allPaymentPermissions) {
      await fx.grant(fx.manager.id, perm);
      await fx.grant(fx.scoped.id, perm);
      await fx.grant(fx.admin.id, perm);
    }
  });

  afterAll(async () => { await fx?.close(); });

  it('fixes #2 & #3: 0.05 advance 5x0.01 slices, time-of-supply rate, INVOICE_PAYMENT reject, and Credit Note vs Refund Voucher guard', async () => {
    const datedCode = await fx.db.organizationTaxCode.create({
      data: {
        code: 'GST-HIST-01', name: 'Dated GST', classification: 'TAXABLE',
        versions: {
          create: [
            { effectiveFrom: new Date('2026-10-01T00:00:00Z'), effectiveTo: new Date('2026-12-01T00:00:00Z'), cgst: '6.00', sgst: '6.00', igst: '12.00', reference: 'Old 12%', status: 'PUBLISHED' },
            { effectiveFrom: new Date('2026-12-01T00:00:00Z'), cgst: '9.00', sgst: '9.00', igst: '18.00', reference: 'New 18%', status: 'PUBLISHED' },
          ],
        },
      },
    });
    // Reject INVOICE_PAYMENT taxability on ADVANCE_RECEIPT & check Nov historical 12% rate
    await fx.api(fx.manager.token).post(payBase, {
      idempotencyKey: 'qa3-bad-cls', clientId: fx.client.id, kind: 'ADVANCE_RECEIPT', amount: '1000.00',
      paymentMethodId: fx.cashMethod.id, effectiveDate: '2026-11-15', taxability: 'INVOICE_PAYMENT', description: 'Bad class',
    }).expect(409);
    const novAdv = (await fx.api(fx.manager.token).post(payBase, {
      idempotencyKey: 'qa3-nov-12', clientId: fx.client.id, kind: 'ADVANCE_RECEIPT', amount: '1120.00',
      paymentMethodId: fx.cashMethod.id, effectiveDate: '2026-11-15', taxability: 'TAXABLE',
      taxCodeId: datedCode.id, placeOfSupply: '29', sacCode: '998314', description: 'Nov 12% service',
    }).expect(201)).body.data;
    expect(novAdv.gstAdvanceSnapshot.rate).toBe('12.00');
    expect(novAdv.gstAdvanceSnapshot.totalTax).toBe('120.00');

    // Micro 0.05 advance split into 5x0.01 slices == full 0.05 tax adjustment (0.01)
    const { acceptance } = await fx.acceptedLarge();
    const agr = (await fx.register('QUOTATION', acceptance.id).expect(201)).body.data;
    const inv = await fx.issueInvoiceForAgreement(agr.lines[0].id, '1000.00');
    const micro = await confirmPayment(fx.manager.token, (await fx.api(fx.manager.token).post(payBase, {
      idempotencyKey: 'qa2-micro', clientId: fx.client.id, kind: 'ADVANCE_RECEIPT', amount: '0.05',
      paymentMethodId: fx.cashMethod.id, effectiveDate: '2026-12-02', taxability: 'TAXABLE',
      taxCodeId: fx.tax.id, placeOfSupply: '29', sacCode: '998314', description: 'Micro adv',
    }).expect(201)).body.data);
    let taxSum = 0;
    for (let i = 1; i <= 5; i++) {
      const a = (await fx.api(fx.manager.token).post(`${payBase}${micro.id}/allocate`, {
        idempotencyKey: `qa2-slice-${i}`, effectiveDate: fx.today, allocations: [{ invoiceId: inv.id, amount: '0.01' }],
      }).expect(200)).body.data.allocations[0];
      taxSum += Number(a.gstAdjustmentSnapshot.taxAdjusted);
    }
    expect(taxSum.toFixed(2)).toBe('0.01');

    // Advance applied to INV -> Statutory Credit Note releases -> Refund does NOT emit duplicate REFUND_VOUCHER
    const advCn = await confirmPayment(fx.manager.token, (await fx.api(fx.manager.token).post(payBase, {
      idempotencyKey: 'qa3-cn-adv', clientId: fx.client.id, kind: 'ADVANCE_RECEIPT', amount: '118.00',
      paymentMethodId: fx.cashMethod.id, effectiveDate: '2026-12-02', taxability: 'TAXABLE',
      taxCodeId: fx.tax.id, placeOfSupply: '29', sacCode: '998314', description: 'CN Refund Check',
    }).expect(201)).body.data);
    const inv2 = await fx.issueInvoiceForAgreement(agr.lines[0].id, '118.00');
    await fx.api(fx.manager.token).post(`${payBase}${advCn.id}/allocate`, {
      idempotencyKey: 'qa3-cn-alloc', effectiveDate: fx.today, allocations: [{ invoiceId: inv2.id, amount: '118.00' }],
    }).expect(200);
    const claim2 = await fx.db.billingClaim.findFirstOrThrow({ where: { invoiceId: inv2.id } });
    const cn = (await fx.api(fx.manager.token).post(`/api/billing/documents/${inv2.id}/credits`, {
      key: 'qa3-stat-cn', mode: 'COMMERCIAL_REDUCTION', taxEffect: 'STATUTORY', reasonCode: 'EXCESS_VALUE_OR_TAX',
      reason: 'Statutory credit', supplyOn: fx.today, gstEvidence: 'Verified domestic B2B service',
      lines: [{ claimId: claim2.id, total: '118.00' }],
    }).expect(201)).body.data;
    const cnApp = await fx.approve(cn);
    await fx.api(fx.manager.token).post(`/api/billing/documents/${cn.id}/actions/issue`, { version: cnApp.version }).expect(200);
    const rfd = (await fx.api(fx.manager.token).post(`${opsBase}payments/${advCn.id}/refunds`, {
      idempotencyKey: 'qa3-cn-rfd', amount: '118.00', reason: 'Post credit payout',
    }).expect(201)).body.data;
    const rfdApp = (await fx.api(fx.scoped.token).post(`${opsBase}refunds/${rfd.id}/decision/approve`, { version: rfd.version }).expect(200)).body.data;
    const disb = (await fx.api(fx.manager.token).post(`${opsBase}refunds/${rfd.id}/disburse`, { version: rfdApp.version }).expect(200)).body.data;
    expect(disb.refundVoucher).toBeNull();
  });

  it('fixes #4 & #9: historical cutoffs, pre/post-clearance cheque bounce & allocation idempotency replay/conflict', async () => {
    const isoClient = (await fx.api(fx.manager.token).post('/api/clients', fx.clientInput('Hist Cutoff Client')).expect(201)).body.data;
    await fx.db.clientAddress.create({
      data: { clientId: isoClient.id, label: 'Billing', line1: 'Road 1', city: 'Bengaluru', state: 'Karnataka', postalCode: '560001', country: 'India', billing: true, defaultBilling: true, createdById: fx.manager.id },
    });
    const decPay = await confirmPayment(fx.manager.token, (await fx.api(fx.manager.token).post(payBase, {
      idempotencyKey: 'qa4-dec-pay', clientId: isoClient.id, kind: 'INVOICE_PAYMENT', amount: '1985.00',
      paymentMethodId: fx.cashMethod.id, effectiveDate: '2026-12-01',
    }).expect(201)).body.data);
    // Pre-clearance bounced cheque NEVER enters confirmed collections
    const preBounce = (await fx.api(fx.manager.token).post(payBase, {
      idempotencyKey: 'qa4-pre-bnc', clientId: isoClient.id, kind: 'INVOICE_PAYMENT', amount: '2500.00',
      paymentMethodId: fx.chequeMethod.id, bankAccountId: fx.bankAccount.id, referenceNumber: 'CHQ-PRE-01',
      chequeDate: '2026-11-25', chequeBank: 'SBI', effectiveDate: '2026-11-25',
    }).expect(201)).body.data;
    const ps = (await fx.api(fx.manager.token).post(`${payBase}${preBounce.id}/actions/submit`, { version: preBounce.version }).expect(200)).body.data;
    const pv = (await fx.api(fx.scoped.token).post(`${payBase}${preBounce.id}/actions/verify`, { version: ps.version }).expect(200)).body.data;
    const pa = (await fx.api(fx.admin.token).post(`${payBase}${preBounce.id}/actions/approve`, { version: pv.version }).expect(200)).body.data;
    const pc = (await fx.api(fx.manager.token).post(`${payBase}${preBounce.id}/actions/confirm`, { version: pa.version }).expect(200)).body.data;
    await fx.api(fx.scoped.token).post(`${payBase}${preBounce.id}/actions/bounce_cheque`, { version: pc.version, effectiveDate: '2026-11-28', reason: 'Dishonored' }).expect(200);

    // Post-clearance bounced cheque: cleared Nov 20, bounced Dec 05 -> Nov statement shows cleared credit; Dec shows net 0
    const postBounce = (await fx.api(fx.manager.token).post(payBase, {
      idempotencyKey: 'qa4-post-bnc', clientId: isoClient.id, kind: 'INVOICE_PAYMENT', amount: '1000.00',
      paymentMethodId: fx.chequeMethod.id, bankAccountId: fx.bankAccount.id, referenceNumber: 'CHQ-POST-02',
      chequeDate: '2026-11-20', chequeBank: 'HDFC', effectiveDate: '2026-11-20',
    }).expect(201)).body.data;
    const pbs = (await fx.api(fx.manager.token).post(`${payBase}${postBounce.id}/actions/submit`, { version: postBounce.version }).expect(200)).body.data;
    const pbv = (await fx.api(fx.scoped.token).post(`${payBase}${postBounce.id}/actions/verify`, { version: pbs.version }).expect(200)).body.data;
    const pba = (await fx.api(fx.admin.token).post(`${payBase}${postBounce.id}/actions/approve`, { version: pbv.version }).expect(200)).body.data;
    const pbc = (await fx.api(fx.manager.token).post(`${payBase}${postBounce.id}/actions/confirm`, { version: pba.version }).expect(200)).body.data;
    const cleared = (await fx.api(fx.scoped.token).post(`${payBase}${postBounce.id}/actions/clear_cheque`, { version: pbc.version, clearedDate: '2026-11-22' }).expect(200)).body.data;
    const bounce = (token: string, version: number, reason: string) => fx.api(token).post(
      payBase + postBounce.id + '/actions/bounce_cheque', { version, effectiveDate: '2026-12-05', reason });
    const simultaneous = await Promise.all([
      bounce(fx.scoped.token, cleared.version, 'Late return'),
      bounce(fx.scoped.token, cleared.version, 'Different bank report'),
    ]);
    expect(simultaneous.map(response => response.status).sort()).toEqual([200, 409]);
    const held = simultaneous.find(response => response.status === 200)!.body.data;
    expect(held.hasPendingChequeReversal).toBe(true);
    expect(held.reversals).toHaveLength(1);
    const first = held.reversals[0];
    expect(first.status).toBe('PENDING_APPROVAL');
    await bounce(fx.scoped.token, cleared.version, first.reason).expect(200);
    const manager = fx.api(fx.manager.token);
    const approve = '/decision/approve';
    const reversalPath = opsBase + 'reversals/';
    await fx.api(fx.scoped.token).post(reversalPath + first.id + approve, { version: first.version }).expect(409);
    await manager.post(reversalPath + first.id + '/confirm', { version: first.version }).expect(409);
    await manager.post(opsBase + 'payments/' + postBounce.id + '/refunds', {
      idempotencyKey: 'held-cheque-refund', amount: '1.00', reason: 'Funds held', effectiveDate: '2026-12-05',
    }).expect(409);
    const heldReport = (await manager.get(opsBase + 'reports/statement/' + isoClient.id + '?from=2026-11-01&to=2026-12-05').expect(200)).body.data;
    expect(heldReport).toMatchObject({ pendingChequeReversalExposure: '1000.00', unallocatedAdvanceCredit: '1985.00' });
    expect(heldReport.entries.map((row: { entryType: string }) => row.entryType)).not.toContain('CHEQUE_BOUNCE');
    await manager.post(reversalPath + first.id + '/decision/reject', { version: first.version }).expect(400);
    await manager.post(reversalPath + first.id + '/decision/reject', { version: first.version, reason: 'Need clearer proof' }).expect(200);
    const retry = (await bounce(fx.scoped.token, held.version, 'Bank confirmed via statement').expect(200)).body.data;
    const second = retry.reversals.find((row: { status: string }) => row.status === 'PENDING_APPROVAL');
    const approved = (await manager.post(reversalPath + second.id + approve, { version: second.version }).expect(200)).body.data;
    const post = () => manager.post(reversalPath + second.id + '/confirm', { version: approved.version, effectiveDate: '2026-12-08' });
    const finalized = await Promise.all([post(), post()]);
    expect(finalized.map(response => response.status)).toEqual([200, 200]);
    expect(await fx.db.paymentReversal.count({ where: { paymentId: postBounce.id, status: 'CONFIRMED' } })).toBe(1);
    expect((await manager.get(opsBase + 'reports/statement/' + isoClient.id + '?from=2026-11-01&to=2026-12-05').expect(200)).body.data).toEqual(heldReport);

    // Statement ending 30 Nov sees cleared 1000.00 (no Dec payment, no pre-clearance bounce, no Dec bounce)
    const novStmt = (await fx.api(fx.manager.token).get(`${opsBase}reports/statement/${isoClient.id}?from=2026-11-01&to=2026-11-30`).expect(200)).body.data;
    expect(novStmt.entries).toHaveLength(1);
    expect(novStmt.unallocatedAdvanceCredit).toBe('1000.00');
    const decStmt = (await fx.api(fx.manager.token).get(`${opsBase}reports/statement/${isoClient.id}?from=2026-11-01&to=2026-12-31`).expect(200)).body.data;
    expect(decStmt.unallocatedAdvanceCredit).toBe('1985.00');
    expect(decStmt.pendingChequeReversalExposure).toBe('0.00');
    expect(decStmt.entries).toContainEqual(expect.objectContaining({ entryType: 'CHEQUE_BOUNCE', date: '2026-12-08', debit: '1000.00' }));

    // Backdated allocation rejected against the received payment and current invoice
    const { acceptance } = await fx.acceptedLarge();
    const agr = (await fx.register('QUOTATION', acceptance.id).expect(201)).body.data;
    const decInv = await fx.issueInvoiceForAgreement(agr.lines[0].id, '500.00');
    const decPayMain = await confirmPayment(fx.manager.token, (await fx.api(fx.manager.token).post(payBase, {
      idempotencyKey: 'qa4-main-p', clientId: fx.client.id, kind: 'INVOICE_PAYMENT', amount: '500.00',
      paymentMethodId: fx.cashMethod.id, effectiveDate: '2026-12-01',
    }).expect(201)).body.data);
    await fx.api(fx.manager.token).post(`${payBase}${decPayMain.id}/allocate`, {
      idempotencyKey: 'qa4-backdate', effectiveDate: '2026-11-10', allocations: [{ invoiceId: decInv.id, amount: '500.00' }],
    }).expect(409);

    // Idempotent retry returns 200 even after unallocatedAmount == 0.00; changed payload throws 409
    const r1 = await fx.api(fx.manager.token).post(`${payBase}${decPayMain.id}/allocate`, {
      idempotencyKey: 'qa9-idem-01', effectiveDate: fx.today, allocations: [{ invoiceId: decInv.id, amount: '500.00' }],
    }).expect(200);
    const r2 = await fx.api(fx.manager.token).post(`${payBase}${decPayMain.id}/allocate`, {
      idempotencyKey: 'qa9-idem-01', effectiveDate: fx.today, allocations: [{ invoiceId: decInv.id, amount: '500.00' }],
    }).expect(200);
    expect(r2.body.data.allocations[0].id).toBe(r1.body.data.allocations[0].id);
    await fx.api(fx.manager.token).post(`${payBase}${decPayMain.id}/allocate`, {
      idempotencyKey: 'qa9-idem-01', effectiveDate: fx.today, allocations: [{ invoiceId: decInv.id, amount: '400.00' }],
    }).expect(409);
    expect(decPay.id).toBeTruthy();
  });

  it('checks reconciliation matching caps, zero-grant preview, source lookups, report parity and confidential errors', async () => {
    // An authenticated employee without payment grants cannot preview or access the contract.
    const unprivileged = await createTaskTestUser(fx.db, fx.app.get(JwtService), 'payments-denied', 'EMPLOYEE', undefined);
    await request(fx.app.getHttpServer()).post(`${opsBase}reconciliation/preview`).set('Authorization', 'Bearer ' + unprivileged.token).field('bankAccountId', fx.bankAccount.id).attach('file', csvFile('X1', '100.00'), 'x.csv').expect(403);
    await fx.api(unprivileged.token).get(`${opsBase}gateway/contract`).expect(403);

    // #11 /api/payments-ops errors are confidential, redacted & carry X-Correlation-Id
    const errOp = await fx.api(fx.manager.token).get(`${opsBase}reports/statement/cmw1234567890123456789012`).expect(404);
    expect(errOp.headers['cache-control']).toContain('no-store');
    expect(errOp.headers['x-correlation-id']).toBeTruthy();
    expect(errOp.body.message).not.toMatch(/cmw[a-z0-9]{20,}/);

    // #5 Recon caps: two 1500 lines cannot match single 2000 payment; mismatch gross rejected; idempotency replay works
    const recPay = await confirmPayment(fx.manager.token, (await fx.api(fx.manager.token).post(payBase, {
      idempotencyKey: 'qa5-pay-2000', clientId: fx.client.id, kind: 'INVOICE_PAYMENT', amount: '2000.00',
      paymentMethodId: fx.bankMethod.id, bankAccountId: fx.bankAccount.id, referenceNumber: 'UTR-CAP-2K', effectiveDate: '2026-12-05',
    }).expect(201)).body.data);
    const imp1 = (await request(fx.app.getHttpServer()).post(`${opsBase}reconciliation/import`).set('Authorization', 'Bearer ' + fx.manager.token).field('bankAccountId', fx.bankAccount.id).attach('file', csvFile('CAP1', '1500.00'), 'c1.csv').expect(201)).body.data;
    const imp2 = (await request(fx.app.getHttpServer()).post(`${opsBase}reconciliation/import`).set('Authorization', 'Bearer ' + fx.manager.token).field('bankAccountId', fx.bankAccount.id).attach('file', csvFile('CAP2', '1500.00'), 'c2.csv').expect(201)).body.data;
    await fx.api(fx.manager.token).post(`${opsBase}reconciliation/match`, {
      matches: [{ statementLineId: imp1.lines[0].id, targetKind: 'CUSTOMER_PAYMENT', targetId: recPay.id, matchedAmount: '1500.00', grossAmount: '1.00', feeAmount: '0' }],
    }).expect(409);
    await fx.api(fx.manager.token).post(`${opsBase}reconciliation/match`, {
      idempotencyKey: 'qa5-match-1', matches: [{ statementLineId: imp1.lines[0].id, targetKind: 'CUSTOMER_PAYMENT', targetId: recPay.id, matchedAmount: '1500.00', feeAmount: '0' }],
    }).expect(201);
    await fx.api(fx.manager.token).post(`${opsBase}reconciliation/match`, {
      matches: [{ statementLineId: imp2.lines[0].id, targetKind: 'CUSTOMER_PAYMENT', targetId: recPay.id, matchedAmount: '1500.00', feeAmount: '0' }],
    }).expect(409);

    const examples: Array<{ projectId: string; invoiceId: string; amount: string }> = [];
    for (const amount of ['600.00', '400.00']) {
      const { acceptance } = await fx.acceptedLarge('5000', '500');
      const project = await fx.project(acceptance.id);
      const agreement = (await fx.register('QUOTATION', acceptance.id).expect(201)).body.data;
      const invoice = await fx.issueInvoiceForAgreement(agreement.lines[0].id, '1000.00');
      examples.push({ projectId: project.id, invoiceId: invoice.id, amount });
    }
    await fx.api(fx.manager.token).post(`${payBase}${recPay.id}/allocate`, {
      idempotencyKey: 'qa10-distinct-project-allocations', effectiveDate: fx.today,
      allocations: examples.map(({ invoiceId, amount }) => ({ invoiceId, amount })),
    }).expect(200);

    // #8 Lookups with clientId loads agreements using `source` cleanly without 500
    const lk = await fx.api(fx.manager.token).get(`${payBase}lookups?clientId=${fx.client.id}`).expect(200);
    expect(lk.body.data.agreements.length).toBeGreaterThan(0);

    // #10 Project/Course/Internship/Deal/Agreement groupings work without double counting & export cleanly
    for (const grp of ['DEAL', 'AGREEMENT', 'PROJECT', 'COURSE', 'INTERNSHIP']) {
      const rep = (await fx.api(fx.manager.token).get(`${opsBase}reports/collections?groupBy=${grp}`).expect(200)).body.data;
      const sum = rep.breakdown.reduce((s: number, b: { gross: string }) => s + Number(b.gross), 0);
      expect(sum.toFixed(2)).toBe(Number(rep.summary.grossCollected).toFixed(2));
      if (grp === 'PROJECT') {
        for (const { projectId, amount } of examples) {
          const group = rep.breakdown.find((row: { key: string }) => row.key === projectId);
          expect(Number(group?.gross).toFixed(2)).toBe(amount);
        }
      }
    }
  });

  optionalPaymentCase('checks simulation policy, advance-intent ceiling and public revocation with optional payment activation', async () => {
    await withOptionalPaymentPolicy(fx.db, async () => {
      // #7 Production NODE_ENV blocks simulation policy & ADVANCE_REQUEST ceiling enforced
      const prevEnv = process.env.NODE_ENV;
      const pol = (await fx.api(fx.manager.token).get(`${opsBase}policy`).expect(200)).body.data;
      try {
        process.env.NODE_ENV = 'production';
        await fx.api(fx.manager.token).patch(`${opsBase}policy`, { version: pol.version, gateway: { provider: 'RAZORPAY', simulationEnabled: true } }).expect(409);
      } finally { process.env.NODE_ENV = prevEnv; }
      await fx.api(fx.manager.token).patch(`${opsBase}policy`, { version: pol.version, gateway: { provider: 'RAZORPAY', simulationEnabled: true } }).expect(200);
      const { acceptance } = await fx.acceptedLarge('5000', '500');
      const agr = (await fx.register('QUOTATION', acceptance.id).expect(201)).body.data;
      const advReq = (await fx.api(fx.manager.token).post('/api/billing/documents', fx.input(agr.lines[0].id, '500.00', { kind: 'ADVANCE_REQUEST', method: 'ADVANCE' })).expect(201)).body.data;
      const advApp = await fx.approve(advReq);
      const advIss = (await fx.api(fx.manager.token).post(`/api/billing/documents/${advReq.id}/actions/issue`, { version: advApp.version }).expect(200)).body.data;
      await fx.api(fx.manager.token).post(`${opsBase}gateway/demo-intent`, { idempotencyKey: 'qa7-over', invoiceId: advIss.id, amount: '501.00' }).expect(409);
      const demoOk = (await fx.api(fx.manager.token).post(`${opsBase}gateway/demo-intent`, { idempotencyKey: 'qa7-demo-ok', invoiceId: advIss.id, amount: '500.00' }).expect(201)).body.data;
      const dTok = demoOk.checkoutUrl.split('/').pop()!;
      await fx.api(fx.manager.token).post(`${opsBase}gateway/intents/${demoOk.intent.id}/revoke`).expect(200);
      await request(fx.app.getHttpServer()).post(`${pubPayBase}checkout/view`).send({ token: dTok }).expect(404);
    });
  });

  it('serializes allocation and refund caps and competing period close/posting', async () => {
    const { acceptance } = await fx.acceptedLarge();
    const agreement = (await fx.register('QUOTATION', acceptance.id).expect(201)).body.data;
    const invoice = await fx.issueInvoiceForAgreement(agreement.lines[0].id, '1000.00');
    const api = fx.api(fx.manager.token);
    const { body } = await api.post(payBase, {
      idempotencyKey: 'concurrent-pay-100', clientId: fx.client.id, kind: 'INVOICE_PAYMENT', amount: '100.00',
      paymentMethodId: fx.cashMethod.id, effectiveDate: fx.today,
    }).expect(201);
    const payment = await confirmPayment(fx.manager.token, body.data);
    const allocated = await Promise.all([1, 2].map(attempt => api.post(payBase + payment.id + '/allocate', {
      idempotencyKey: 'concurrent-allocate-' + attempt,
      allocations: [{ invoiceId: invoice.id, amount: '75.00' }],
    })));
    expect(allocated.map(row => row.status).sort()).toEqual([200, 409]);
    expect(await fx.db.paymentAllocation.count({ where: { paymentId: payment.id } })).toBe(1);
    expect((await fx.db.paymentRecord.findUniqueOrThrow({ where: { id: payment.id } })).unallocatedAmount.toFixed(2)).toBe('25.00');

    const postRefund = (key: string, amount: string, effectiveDate = fx.today) =>
      api.post(opsBase + 'payments/' + payment.id + '/refunds', { idempotencyKey: key, amount, effectiveDate, reason: 'Isolated concurrency test' });
    const refunds = await Promise.all([postRefund('concurrent-refund-a', '20.00'), postRefund('concurrent-refund-b', '20.00')]);
    expect(refunds.map(row => row.status).sort()).toEqual([201, 409]);
    expect(await fx.db.paymentRefund.count({ where: { paymentId: payment.id, status: 'PENDING_APPROVAL' } })).toBe(1);

    const period = (await api.post(opsBase + 'periods', {
      code: 'RACE2033', fiscalYear: 2033, periodMonth: 1, startsOn: '2033-01-01', endsOn: '2033-01-31',
    }).expect(201)).body.data;
    const [close, post] = await Promise.all([
      api.post(opsBase + 'periods/' + period.id + '/close', { reason: 'Isolated race' }),
      postRefund('concurrent-period-refund', '1.00', '2033-01-02'),
    ]);
    expect([close.status, post.status].sort()).toEqual([201, 409]);
    const periodRow = await fx.db.financialPeriod.findUniqueOrThrow({ where: { id: period.id } });
    expect(periodRow.status).toBe(close.status === 201 ? 'CLOSED' : 'OPEN');
    expect(await fx.db.paymentRefund.count({ where: { paymentId: payment.id, effectiveDate: new Date('2033-01-02') } })).toBe(post.status === 201 ? 1 : 0);
  });
});
