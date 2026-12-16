import { optionalPaymentCase, withOptionalPaymentPolicy } from './phase13-optional-policy';
import request from 'supertest';
import { allPaymentPermissions, opsBase, payBase, paymentFixture, pubPayBase } from './phase13-fixture';

describe('Phase 13 Centralized Payments, GST, Allocations, Refunds & Restrictions (e2e)', () => {
  jest.setTimeout(120000);
  let fx: Awaited<ReturnType<typeof paymentFixture>>;

  beforeAll(async () => {
    fx = await paymentFixture();
    // Verify zero automatic grants on p13* permissions before explicit grants
    const autoGrants = await fx.db.rolePermission.count({ where: { permissionId: { startsWith: 'p13' } } });
    expect(autoGrants).toBe(0);
    for (const perm of allPaymentPermissions) {
      await fx.grant(fx.manager.id, perm);
      await fx.grant(fx.scoped.id, perm);
      await fx.grant(fx.admin.id, perm);
    }
  });

  afterAll(async () => {
    await fx?.close();
  });

  it('enforces explicit DENY, non-cash duplicate refs, independent review, stale approval invalidation & CASH repeats', async () => {
    // Explicit DENY blocks payments.record even for granted role
    const pRec = await fx.db.permission.findUniqueOrThrow({ where: { code: 'payments.record' } });
    await fx.db.userPermission.update({
      where: { userId_permissionId: { userId: fx.scoped.id, permissionId: pRec.id } },
      data: { effect: 'DENY' },
    });
    await fx.api(fx.scoped.token).post(payBase, {
      idempotencyKey: 'deny-test-001', clientId: fx.client.id, kind: 'INVOICE_PAYMENT', amount: '500.00', paymentMethodId: fx.cashMethod.id,
    }).expect(403);
    await fx.db.userPermission.update({
      where: { userId_permissionId: { userId: fx.scoped.id, permissionId: pRec.id } },
      data: { effect: 'ALLOW' },
    });

    // Non-cash without reference cannot submit
    const upi1 = (await fx.api(fx.manager.token).post(payBase, {
      idempotencyKey: 'upi-noref-001', clientId: fx.client.id, kind: 'INVOICE_PAYMENT', amount: '1000.00',
      paymentMethodId: fx.upiMethod.id, bankAccountId: fx.bankAccount.id, effectiveDate: '2026-12-01',
    }).expect(201)).body.data;
    await fx.api(fx.manager.token).post(`${payBase}${upi1.id}/actions/submit`, { version: upi1.version }).expect(409);

    // Edit draft adds reference; duplicate reference is blocked on second payment
    const edited = (await fx.api(fx.manager.token).patch(`${payBase}${upi1.id}`, {
      version: upi1.version, amount: '1200.00', referenceNumber: 'UTR-990011',
    }).expect(200)).body.data;
    await fx.api(fx.manager.token).post(payBase, {
      idempotencyKey: 'upi-dup-002', clientId: fx.client.id, kind: 'INVOICE_PAYMENT', amount: '1200.00',
      paymentMethodId: fx.upiMethod.id, bankAccountId: fx.bankAccount.id, referenceNumber: 'utr 990011',
    }).expect(409);

    // Submit -> Verify -> Creator cannot self-approve -> Independent approve -> Confirm -> Receipt issued
    const sub = (await fx.api(fx.manager.token).post(`${payBase}${edited.id}/actions/submit`, { version: edited.version }).expect(200)).body.data;
    const ver = (await fx.api(fx.scoped.token).post(`${payBase}${edited.id}/actions/verify`, { version: sub.version }).expect(200)).body.data;
    await fx.api(fx.manager.token).post(`${payBase}${edited.id}/actions/approve`, { version: ver.version }).expect(409);
    // Verifier cannot also approve same snapshot
    await fx.api(fx.scoped.token).post(`${payBase}${edited.id}/actions/approve`, { version: ver.version }).expect(409);

    // SuperAdmin approves & confirms
    const app = (await fx.api(fx.admin.token).post(`${payBase}${edited.id}/actions/approve`, { version: ver.version }).expect(200)).body.data;
    const conf = (await fx.api(fx.manager.token).post(`${payBase}${edited.id}/actions/confirm`, { version: app.version }).expect(200)).body.data;
    expect(conf.status).toBe('CONFIRMED');
    expect(Number(conf.unallocatedAmount)).toBe(1200);
    expect(conf.receipts[0].kind).toBe('PAYMENT_RECEIPT');

    // Multiple repeated CASH payments allowed
    for (let i = 1; i <= 2; i++) {
      await fx.api(fx.manager.token).post(payBase, {
        idempotencyKey: `cash-ok-00${i}`, clientId: fx.client.id, kind: 'INVOICE_PAYMENT', amount: '500.00',
        paymentMethodId: fx.cashMethod.id, effectiveDate: '2026-11-15',
      }).expect(201);
    }
  });

  it('handles allocations, oldest-due auto-allocate, Credit Note nonzero rounding & LIFO excess release', async () => {
    const { acceptance } = await fx.acceptedLarge();
    const agrRes = await fx.register('QUOTATION', acceptance.id).expect(201);
    const agr = agrRes.body.data;
    const line = agr.lines[0];
    const inv = await fx.issueInvoiceForAgreement(line.id, '1000.00');

    // Create & confirm 1200.00 payment (overpayment vs 1000.00 invoice)
    const p = (await fx.api(fx.manager.token).post(payBase, {
      idempotencyKey: 'alloc-pay-001', clientId: fx.client.id, kind: 'INVOICE_PAYMENT', amount: '1200.00',
      paymentMethodId: fx.bankMethod.id, bankAccountId: fx.bankAccount.id, referenceNumber: 'NEFT-ALLOC-1', effectiveDate: fx.today,
    }).expect(201)).body.data;
    const sub = (await fx.api(fx.manager.token).post(`${payBase}${p.id}/actions/submit`, { version: p.version }).expect(200)).body.data;
    const ver = (await fx.api(fx.scoped.token).post(`${payBase}${p.id}/actions/verify`, { version: sub.version }).expect(200)).body.data;
    const app = (await fx.api(fx.admin.token).post(`${payBase}${p.id}/actions/approve`, { version: ver.version }).expect(200)).body.data;
    const conf = (await fx.api(fx.manager.token).post(`${payBase}${p.id}/actions/confirm`, { version: app.version, autoAllocate: true }).expect(200)).body.data;
    expect(Number(conf.allocatedAmount)).toBeGreaterThan(0);

    // Issue partial Credit Note of 400.00 against inv; excess allocation releases LIFO onto unallocatedAmount
    const claim = await fx.db.billingClaim.findFirstOrThrow({ where: { invoiceId: inv.id } });
    const cnDraft = (await fx.api(fx.manager.token).post(`/api/billing/documents/${inv.id}/credits`, {
      key: 'cn-rel-001', mode: 'COMMERCIAL_REDUCTION', taxEffect: 'COMMERCIAL_ONLY', reason: 'Scope reduction',
      lines: [{ claimId: claim.id, total: '400.00' }],
    }).expect(201)).body.data;
    const cnApp = await fx.approve(cnDraft);
    await fx.api(fx.manager.token).post(`/api/billing/documents/${cnDraft.id}/actions/issue`, { version: cnApp.version }).expect(200);

    const invSum = (await fx.api(fx.manager.token).get(`${payBase}invoices/${inv.id}/summary`).expect(200)).body.data;
    expect(invSum.summary.outstanding).toBe('0.00');
    const pAfter = (await fx.api(fx.manager.token).get(`${payBase}${p.id}`).expect(200)).body.data;
    expect(Number(pAfter.unallocatedAmount)).toBeGreaterThanOrEqual(600);
  });

  it('handles Section 13(2) Advance Receipt Voucher, Tax Invoice application, Refund Voucher & Cheque bounce', async () => {
    // 1. Taxable Service Advance -> RECEIPT_VOUCHER
    const adv = (await fx.api(fx.manager.token).post(payBase, {
      idempotencyKey: 'adv-gst-001', clientId: fx.client.id, kind: 'ADVANCE_RECEIPT', amount: '11800.00',
      paymentMethodId: fx.bankMethod.id, bankAccountId: fx.bankAccount.id, referenceNumber: 'NEFT-ADV-1',
      effectiveDate: '2026-12-01', taxability: 'TAXABLE', taxCodeId: fx.tax.id, placeOfSupply: '29', sacCode: '998314', description: 'CRM Advisory Advance',
    }).expect(201)).body.data;
    const sub = (await fx.api(fx.manager.token).post(`${payBase}${adv.id}/actions/submit`, { version: adv.version }).expect(200)).body.data;
    const ver = (await fx.api(fx.scoped.token).post(`${payBase}${adv.id}/actions/verify`, { version: sub.version }).expect(200)).body.data;
    const app = (await fx.api(fx.admin.token).post(`${payBase}${adv.id}/actions/approve`, { version: ver.version }).expect(200)).body.data;
    const conf = (await fx.api(fx.manager.token).post(`${payBase}${adv.id}/actions/confirm`, { version: app.version }).expect(200)).body.data;
    expect(conf.receipts[0].kind).toBe('RECEIPT_VOUCHER');
    expect(conf.gstAdvanceSnapshot.totalTax).toBe('1800.00');

    // 2. Refund unallocated portion -> independent approval -> disbursement -> REFUND_VOUCHER
    const rfd = (await fx.api(fx.manager.token).post(`${opsBase}payments/${adv.id}/refunds`, {
      idempotencyKey: 'rfd-gst-001', amount: '5900.00', reason: 'Partial contract reduction',
    }).expect(201)).body.data;
    await fx.api(fx.manager.token).post(`${opsBase}refunds/${rfd.id}/decision/approve`, { version: rfd.version }).expect(409);
    const rfdApp = (await fx.api(fx.scoped.token).post(`${opsBase}refunds/${rfd.id}/decision/approve`, { version: rfd.version }).expect(200)).body.data;
    const disb = (await fx.api(fx.manager.token).post(`${opsBase}refunds/${rfd.id}/disburse`, {
      version: rfdApp.version, transactionRef: 'UTR-REF-1',
    }).expect(200)).body.data;
    expect(disb.refund.status).toBe('DISBURSED');
    expect(disb.refundVoucher.kind).toBe('REFUND_VOUCHER');

    // 3. Cheque pending clearance -> bounce
    const chq = (await fx.api(fx.manager.token).post(payBase, {
      idempotencyKey: 'chq-bounce-001', clientId: fx.client.id, kind: 'INVOICE_PAYMENT', amount: '2500.00',
      paymentMethodId: fx.chequeMethod.id, bankAccountId: fx.bankAccount.id, referenceNumber: 'CHQ-77881',
      chequeDate: '2026-12-01', chequeBank: 'ICICI', effectiveDate: '2026-12-01',
    }).expect(201)).body.data;
    const cs = (await fx.api(fx.manager.token).post(`${payBase}${chq.id}/actions/submit`, { version: chq.version }).expect(200)).body.data;
    const cv = (await fx.api(fx.scoped.token).post(`${payBase}${chq.id}/actions/verify`, { version: cs.version }).expect(200)).body.data;
    const ca = (await fx.api(fx.admin.token).post(`${payBase}${chq.id}/actions/approve`, { version: cv.version }).expect(200)).body.data;
    const pc = (await fx.api(fx.manager.token).post(`${payBase}${chq.id}/actions/confirm`, { version: ca.version }).expect(200)).body.data;
    expect(pc.status).toBe('PENDING_CLEARANCE');
    const bnc = (await fx.api(fx.scoped.token).post(`${payBase}${chq.id}/actions/bounce_cheque`, { version: pc.version, reason: 'Insufficient funds' }).expect(200)).body.data;
    expect(bnc.status).toBe('BOUNCED');

    // Verify public endpoint rejects invalid token cleanly
    await request(fx.app.getHttpServer()).post(`${pubPayBase}receipt/view`).send({ token: 'invalid' }).expect(400);
  });

  const prepProject = async (proj: { id: string; version: number }) => {
    await fx.db.projectMilestone.create({ data: { projectId: proj.id, name: 'Delivery', weight: '100.00', displayOrder: 1 } });
    return (await fx.api(fx.manager.token).post(`/api/projects/${proj.id}/lifecycle`, { version: proj.version, status: 'PLANNED' }).expect(201)).body.data;
  };

  it('issues Credit Notes on rounded invoices and commences Projects with optional restrictions disabled', async () => {
    // 1. Credit Note against nonzero-rounded invoice (RUPEE rounding)
    const bp = (await fx.api(fx.manager.token).get('/api/billing/approvals/policy').expect(200)).body.data;
    await fx.api(fx.manager.token).put('/api/billing/approvals/policy').send({ ...bp, rounding: 'RUPEE' }).expect(200);
    const reg = (await fx.api(fx.manager.token).post('/api/billing/agreements/direct', {
      key: 'rnd-agr-001', clientId: fx.client.id, currency: 'INR', place: '29', kind: 'INVOICE',
      commercialReference: 'Rounding CN Check', terms: 'Direct service',
      overallDiscount: { type: 'FIXED', value: '10.00' },
      lines: [{ description: 'Service', unit: 'service', quantity: '1', rate: '100.01', sacHsn: '998314', taxCodeId: fx.tax.id, taxMode: 'EXCLUSIVE', discount: { type: 'FIXED', value: '0.01' } }],
    }).expect(201)).body.data;
    const inv = await fx.issueInvoiceForAgreement(reg.lines[0].id, '106.20');
    expect(inv.financial.rounding).toBe('-0.20');
    const claim = await fx.db.billingClaim.findFirstOrThrow({ where: { invoiceId: inv.id } });
    const cn = (await fx.api(fx.manager.token).post(`/api/billing/documents/${inv.id}/credits`, {
      key: 'cn-rnd-001', mode: 'COMMERCIAL_REDUCTION', taxEffect: 'COMMERCIAL_ONLY', reason: 'Rounded invoice credit',
      lines: [{ claimId: claim.id, total: '50.00' }],
    }).expect(201)).body.data;
    const cnApp = await fx.approve(cn);
    await fx.api(fx.manager.token).post(`/api/billing/documents/${cn.id}/actions/issue`, { version: cnApp.version }).expect(200);

    const { acceptance: acc1 } = await fx.acceptedLarge();
    const proj1 = await prepProject(await fx.project(acc1.id));
    await fx.api(fx.manager.token).post(`/api/projects/${proj1.id}/lifecycle`, { version: proj1.version, status: 'IN_PROGRESS' }).expect(201);
  });

  optionalPaymentCase('enforces operational restriction gates when optional Project commencement is enabled', async () => {
    await withOptionalPaymentPolicy(fx.db, async () => {
      const pol = (await fx.api(fx.manager.token).get(`${opsBase}policy`).expect(200)).body.data;
      await fx.api(fx.manager.token).patch(`${opsBase}policy`, {
        version: pol.version,
        operationalRestrictions: { projectCommencement: true, courseEnrollment: false, courseCommencement: false, internshipCommencement: true, requiredPercent: '10.00' },
      }).expect(200);

      const { acceptance: acc2 } = await fx.acceptedLarge();
      await fx.register('QUOTATION', acc2.id).expect(201);
      const proj2 = await prepProject(await fx.project(acc2.id));
      const pOv = await fx.db.permission.findUniqueOrThrow({ where: { code: 'payments.override_restriction' } });
      await fx.db.userPermission.update({ where: { userId_permissionId: { userId: fx.manager.id, permissionId: pOv.id } }, data: { effect: 'DENY' } });
      await fx.api(fx.manager.token).post(`/api/projects/${proj2.id}/lifecycle`, { version: proj2.version, status: 'IN_PROGRESS' }).expect(409);

      await fx.db.userPermission.update({ where: { userId_permissionId: { userId: fx.manager.id, permissionId: pOv.id } }, data: { effect: 'ALLOW' } });
      await fx.api(fx.manager.token).post(`/api/projects/${proj2.id}/lifecycle`, {
        version: proj2.version, status: 'IN_PROGRESS', paymentOverrideReason: 'Director approved urgent kickoff',
      }).expect(201);

      // FREE internship is always excluded from payment restrictions
      const freePlan = await fx.db.offeringPlan.create({
        data: {
          code: 'FREE-INT-01', offeringId: fx.internship.id, title: 'Free Internship', status: 'ACTIVE',
          durationValue: 4, durationUnit: 'WEEK', mode: 'HYBRID', currency: 'INR', financialType: 'FREE', createdById: fx.manager.id,
        },
      });
      const freeBatch = await fx.createBatch({
        kind: 'INTERNSHIP', offeringId: fx.internship.id, planId: freePlan.id, attendanceBasis: 'DAILY',
      });
      await fx.active(freeBatch.id);
    });
  });
});
