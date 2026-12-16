import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { createTaskTestUser } from './e2e/session-fixtures';
import { allPaymentPermissions, opsBase, payBase, paymentFixture } from './phase13-fixture';

describe('Phase 13 method and amount approval rules', () => {
  jest.setTimeout(120000);
  let fx: Awaited<ReturnType<typeof paymentFixture>>;
  let fourth: Awaited<ReturnType<typeof createTaskTestUser>>;
  const policy = opsBase + 'policy';

  beforeAll(async () => {
    fx = await paymentFixture();
    for (const perm of allPaymentPermissions) {
      await fx.grant(fx.manager.id, perm);
      await fx.grant(fx.scoped.id, perm);
      await fx.grant(fx.admin.id, perm);
    }
    fourth = await createTaskTestUser(fx.db, fx.app.get(JwtService), 'FINAL_APPROVER', 'EMPLOYEE', fx.departmentId);
    for (const permission of ['clients.view', 'payments.view', 'payments.approve']) await fx.grant(fourth.id, permission);
    await fx.grant(fourth.id, 'payments.configure', 'ALL', 'DENY');
  });

  afterAll(async () => { await fx?.close(); });

  const review = (token: string, p: { id: string; version: number }, act: string) =>
    fx.api(token).post(payBase + p.id + '/actions/' + act, { version: p.version });

  it('enforces method selection, inclusive amounts, independent counts and stale review', async () => {
    const manager = fx.api(fx.manager.token);
    const initial = (await manager.get(policy).expect(200)).body.data;
    expect(initial.paymentMethods).toEqual(expect.arrayContaining([expect.objectContaining({ id: fx.cashMethod.id })]));
    const always = { target: 'PAYMENT', minAmount: '0.00', requireVerification: true, minApprovals: 1 };
    const cash = {
      target: 'PAYMENT', minAmount: '100.00', requireVerification: false, minApprovals: 2, paymentMethodIds: [fx.cashMethod.id],
    };
    await fx.api(fourth.token).patch(policy, { version: initial.version, approvalRules: [cash] }).expect(403);
    await manager.patch(policy, { version: initial.version, approvalRules: [{ ...cash, paymentMethodIds: ['missing'] }] }).expect(400);
    const configured = (await manager.patch(policy, { version: initial.version, approvalRules: [cash, always] }).expect(200)).body.data;
    expect(configured.config.approvalRules).toEqual(expect.arrayContaining([
      expect.objectContaining({ paymentMethodIds: [fx.cashMethod.id] }),
      expect.objectContaining({ paymentMethodIds: [] }),
    ]));

    async function submitted(key: string, amount: string, paymentMethodId: string) {
      const draft = (await manager.post(payBase, {
        idempotencyKey: key, kind: 'INVOICE_PAYMENT', clientId: fx.client.id, amount, paymentMethodId, effectiveDate: '2026-12-02',
        ...(paymentMethodId !== fx.cashMethod.id ? { referenceNumber: 'UPI-APPROVAL-10000' } : {}),
      }).expect(201)).body.data;
      const sub = (await review(fx.manager.token, draft, 'submit').expect(200)).body.data;
      expect(sub.status).toBe('PENDING_VERIFICATION');
      await review(fx.admin.token, sub, 'approve').expect(409);
      return (await review(fx.scoped.token, sub, 'verify').expect(200)).body.data;
    }

    const below = await submitted('method-rules-below', '99.99', fx.cashMethod.id);
    expect((await review(fx.admin.token, below, 'approve').expect(200)).body.data.status).toBe('APPROVED');
    const other = await submitted('method-rules-other', '100.00', fx.upiMethod.id);
    expect((await review(fx.admin.token, other, 'approve').expect(200)).body.data.status).toBe('APPROVED');
    const exact = await submitted('method-rules-exact', '100.00', fx.cashMethod.id);
    await review(fx.manager.token, exact, 'approve').expect(409);
    await review(fx.scoped.token, exact, 'approve').expect(409);
    const pending = (await review(fx.admin.token, exact, 'approve').expect(200)).body.data;
    expect(pending.status).toBe('PENDING_APPROVAL');
    await review(fx.admin.token, pending, 'approve').expect(409);
    await review(fx.manager.token, pending, 'confirm').expect(409);
    const approved = (await review(fourth.token, pending, 'approve').expect(200)).body.data;
    expect(approved.status).toBe('APPROVED');

    const reordered = (await manager.patch(policy, { version: configured.version, approvalRules: [always, cash] }).expect(200)).body.data;
    const detail = () => manager.get(payBase + exact.id).expect(200);
    expect((await detail()).body.data.approvalRestartRequired).toBe(false);
    await manager.patch(policy, { version: reordered.version, approvalRules: [always, { ...cash, minApprovals: 1 }] }).expect(200);
    expect((await detail()).body.data.approvalRestartRequired).toBe(true);
    await review(fx.manager.token, approved, 'confirm').expect(409);
    const restarted = (await review(fx.manager.token, approved, 'submit').expect(200)).body.data;
    const verified = (await review(fx.scoped.token, restarted, 'verify').expect(200)).body.data;
    const finalApproval = (await review(fx.admin.token, verified, 'approve').expect(200)).body.data;
    expect((await review(fx.manager.token, finalApproval, 'confirm').expect(200)).body.data.status).toBe('CONFIRMED');
  });

  it('invalidates approved review after evidence changes while retaining fail-closed scanning', async () => {
    const manager = fx.api(fx.manager.token);
    const draft = (await manager.post(payBase, { idempotencyKey: 'final-review-evidence', clientId: fx.client.id,
      kind: 'INVOICE_PAYMENT', paymentMethodId: fx.cashMethod.id, effectiveDate: fx.today, amount: '20.00',
    }).expect(201)).body.data;
    const submitted = (await review(fx.manager.token, draft, 'submit').expect(200)).body.data;
    const verified = (await review(fx.scoped.token, submitted, 'verify').expect(200)).body.data;
    const approved = (await review(fx.admin.token, verified, 'approve').expect(200)).body.data;
    const bytes = Buffer.from('%PDF-1.4\n% Isolated evidence fixture\n%%EOF\n');
    const upload = () => request(fx.app.getHttpServer()).post(payBase + draft.id + '/evidence')
      .set('Authorization', 'Bearer ' + fx.manager.token).attach('file', bytes, 'evidence.pdf');
    fx.setScannerEnabled(false);
    try { await upload().expect(503); }
    finally { fx.setScannerEnabled(true); }
    expect((await manager.get(payBase + draft.id).expect(200)).body.data.approvalRestartRequired).toBe(false);

    await upload().expect(201);
    const changed = (await manager.get(payBase + draft.id).expect(200)).body.data;
    expect(changed.approvalRestartRequired).toBe(true);
    expect(changed.evidenceMedia.fileSizeBytes).toBe(bytes.length);
    expect(changed.version).toBe(approved.version + 1);
    await review(fx.manager.token, changed, 'confirm').expect(409);
    const restarted = (await review(fx.manager.token, changed, 'submit').expect(200)).body.data;
    expect(restarted.status).toBe('PENDING_VERIFICATION');
    expect(restarted.reviews).toHaveLength(2);
  });

  it('freezes allocated cheque funds and posts exactly one compensating release after independent review', async () => {
    const api = fx.api(fx.manager.token);
    const { acceptance } = await fx.acceptedLarge();
    const agreement = (await fx.register('QUOTATION', acceptance.id).expect(201)).body.data;
    const invoice = await fx.issueInvoiceForAgreement(agreement.lines[0].id, '240.00');
    const draft = (await api.post(payBase, { idempotencyKey: 'final-cheque-compensation', clientId: fx.client.id,
      kind: 'INVOICE_PAYMENT', paymentMethodId: fx.chequeMethod.id, bankAccountId: fx.bankAccount.id,
      amount: '200.00', chequeDate: '2031-03-02', chequeBank: 'SBI', referenceNumber: 'CHQ-COMPENSATE-FINAL',
      effectiveDate: '2031-03-02',
    }).expect(201)).body.data;
    const submitted = (await review(fx.manager.token, draft, 'submit').expect(200)).body.data;
    const verified = (await review(fx.scoped.token, submitted, 'verify').expect(200)).body.data;
    const approved = (await review(fx.admin.token, verified, 'approve').expect(200)).body.data;
    const preClear = (await review(fx.manager.token, approved, 'confirm').expect(200)).body.data;
    const cleared = (await fx.api(fx.scoped.token).post(payBase + draft.id + '/actions/clear_cheque', {
      version: preClear.version, clearedDate: '2031-03-03',
    }).expect(200)).body.data;

    const allocate = (idempotencyKey: string, amount: string) => api.post(payBase + draft.id + '/allocate', {
      idempotencyKey, effectiveDate: '2031-03-05', allocations: [{ invoiceId: invoice.id, amount }],
    });
    await allocate('final-cheque-first-allocation', '75.00').expect(200);
    const period = (await api.post(opsBase + 'periods', {
      code: 'FINAL203103', fiscalYear: 2030, periodMonth: 3, startsOn: '2031-03-01', endsOn: '2031-03-31',
    }).expect(201)).body.data;
    const version = (await api.get(payBase + cleared.id).expect(200)).body.data.version;
    const held = (await api.post(payBase + draft.id + '/actions/bounce_cheque', {
      version, effectiveDate: '2031-03-06', reason: 'Bank return documented',
    }).expect(200)).body.data;
    expect(Number(held.allocatedAmount)).toBe(75);
    await allocate('final-cheque-held-allocation', '10.00').expect(409);
    const close = () => api.post(opsBase + 'periods/' + period.id + '/close', { reason: 'Isolated closing review' });
    await close().expect(409);
    const reversal = held.reversals[0];
    expect(await fx.db.paymentAllocation.count({ where: { relatedReversalId: reversal.id } })).toBe(0);
    const ready = (await fx.api(fx.admin.token).post(opsBase + 'reversals/' + reversal.id + '/decision/approve', {
      version: reversal.version,
    }).expect(200)).body.data;
    await close().expect(409);
    await api.post(opsBase + 'reversals/' + reversal.id + '/confirm', { version: ready.version }).expect(200);
    const events = await fx.db.paymentAllocation.findMany({ where: { paymentId: draft.id }, orderBy: { effectiveDate: 'asc' } });
    expect(events.map(e => ({ type: e.eventType, amount: e.amount.toFixed(2), reversal: e.relatedReversalId }))).toEqual([
      { type: 'ALLOCATE', amount: '75.00', reversal: null },
      { type: 'RELEASE', amount: '75.00', reversal: reversal.id },
    ]);
    const final = (await api.get(payBase + draft.id).expect(200)).body.data;
    expect(final.status).toBe('BOUNCED');
    expect(Number(final.allocatedAmount)).toBe(0);
    expect(Number(final.unallocatedAmount)).toBe(0);
    expect(Number(final.reversedAmount)).toBe(200);
    await close().expect(201);
  });
});
