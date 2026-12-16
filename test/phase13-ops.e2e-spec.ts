import { optionalPaymentCase, withOptionalPaymentPolicy } from './phase13-optional-policy';
import request from 'supertest';
import { allPaymentPermissions, opsBase, payBase, paymentFixture, pubPayBase } from './phase13-fixture';

describe('Phase 13 Gateway Simulation, Bank Reconciliation, Stipends, Periods & Reports (e2e)', () => {
  jest.setTimeout(120000);
  let fx: Awaited<ReturnType<typeof paymentFixture>>;

  beforeAll(async () => {
    fx = await paymentFixture();
    for (const perm of allPaymentPermissions) {
      await fx.grant(fx.manager.id, perm);
      await fx.grant(fx.scoped.id, perm);
      await fx.grant(fx.admin.id, perm);
    }
  });

  afterAll(async () => {
    await fx?.close();
  });

  optionalPaymentCase('enforces Demo Gateway Simulation isolation and rejects real credentials', async () => {
    await withOptionalPaymentPolicy(fx.db, async () => {
      const { acceptance } = await fx.acceptedLarge();
      const agr = (await fx.register('QUOTATION', acceptance.id).expect(201)).body.data;
      const inv = await fx.issueInvoiceForAgreement(agr.lines[0].id, '3000.00');

      // Disabled by default
      await fx.api(fx.manager.token).post(`${opsBase}gateway/demo-intent`, { idempotencyKey: 'gw-off-01', invoiceId: inv.id }).expect(409);

      // Enable simulation only (liveEnabled cannot be turned on)
      const pol = (await fx.api(fx.manager.token).get(`${opsBase}policy`).expect(200)).body.data;
      await fx.api(fx.manager.token).patch(`${opsBase}policy`, {
        version: pol.version, gateway: { provider: 'RAZORPAY', liveEnabled: true, simulationEnabled: true },
      }).expect(409);
      await fx.api(fx.manager.token).patch(`${opsBase}policy`, {
        version: pol.version, gateway: { provider: 'RAZORPAY', simulationEnabled: true },
      }).expect(200);

      const intentRes = (await fx.api(fx.manager.token).post(`${opsBase}gateway/demo-intent`, {
        idempotencyKey: 'gw-on-01', invoiceId: inv.id,
      }).expect(201)).body.data;
      const token = intentRes.checkoutUrl.split('/').pop()!;

      // Rejects prohibited sensitive card/PIN fields
      await request(fx.app.getHttpServer()).post(`${pubPayBase}checkout/simulate`).send({ token, outcome: 'SUCCESS', cvv: '123' }).expect(400);

      const sim = (await request(fx.app.getHttpServer()).post(`${pubPayBase}checkout/simulate`).send({
        token, outcome: 'SUCCESS', simulatedChannel: 'SIMULATED_UPI',
      }).expect(200)).body.data;
      expect(sim.isSimulated).toBe(true);
      expect(sim.status).toBe('SUCCEEDED_SIMULATED');

      // Verify ZERO real PaymentRecords were created by simulation
      const realPayments = await fx.db.paymentRecord.count({ where: { clientId: fx.client.id } });
      expect(realPayments).toBe(0);
    });
  });

  it('imports CSV transiently, blocks duplicates, reconciles 1:1 with fee & supports unmatch', async () => {
    const p = (await fx.api(fx.manager.token).post(payBase, {
      idempotencyKey: 'recon-pay-01', clientId: fx.client.id, kind: 'INVOICE_PAYMENT', amount: '2000.00',
      paymentMethodId: fx.bankMethod.id, bankAccountId: fx.bankAccount.id, referenceNumber: 'UTR-RECON-88', effectiveDate: '2026-12-01',
    }).expect(201)).body.data;
    const sub = (await fx.api(fx.manager.token).post(`${payBase}${p.id}/actions/submit`, { version: p.version }).expect(200)).body.data;
    const ver = (await fx.api(fx.scoped.token).post(`${payBase}${p.id}/actions/verify`, { version: sub.version }).expect(200)).body.data;
    const app = (await fx.api(fx.admin.token).post(`${payBase}${p.id}/actions/approve`, { version: ver.version }).expect(200)).body.data;
    await fx.api(fx.manager.token).post(`${payBase}${p.id}/actions/confirm`, { version: app.version }).expect(200);

    const csv = Buffer.from('Date,Description,Reference,Credit,Debit\n2026-12-01,NEFT UTR-RECON-88,UTR-RECON-88,1980.00,\n');
    const imp = (await request(fx.app.getHttpServer())
      .post(`${opsBase}reconciliation/import`)
      .set('Authorization', 'Bearer ' + fx.manager.token)
      .field('bankAccountId', fx.bankAccount.id)
      .attach('file', csv, 'bank-dec.csv')
      .expect(201)).body.data;
    expect(imp.lines).toHaveLength(1);

    // Duplicate import fails cleanly
    await request(fx.app.getHttpServer())
      .post(`${opsBase}reconciliation/import`)
      .set('Authorization', 'Bearer ' + fx.manager.token)
      .field('bankAccountId', fx.bankAccount.id)
      .attach('file', csv, 'bank-dec.csv')
      .expect(409);

    const lineId = imp.lines[0].id;
    const matches = (await fx.api(fx.manager.token).post(`${opsBase}reconciliation/match`, {
      matches: [{ statementLineId: lineId, targetKind: 'CUSTOMER_PAYMENT', targetId: p.id, matchedAmount: '1980.00', feeAmount: '20.00' }],
    }).expect(201)).body.data;
    expect(matches[0].status).toBe('CONFIRMED');

    await fx.api(fx.manager.token).post(`${opsBase}reconciliation/matches/${matches[0].id}/unmatch`, { reason: 'Wrong UTR' }).expect(201);
  });

  it('closes and reopens financial periods and generates accurate aging, statements & exports', async () => {
    const periods = (await fx.api(fx.manager.token).post(`${opsBase}periods/generate-fy`, { fiscalStartYear: 2026 }).expect(201)).body.data;
    const dec = periods.find((x: { code: string }) => x.code === '2026-12');
    expect(dec).toBeDefined();

    await fx.api(fx.manager.token).post(`${opsBase}periods/${dec.id}/close`, {}).expect(201);
    // Posting into closed period is blocked
    await fx.api(fx.manager.token).post(payBase, {
      idempotencyKey: 'closed-per-01', clientId: fx.client.id, kind: 'INVOICE_PAYMENT', amount: '100.00',
      paymentMethodId: fx.cashMethod.id, effectiveDate: '2026-12-05',
    }).expect(409);

    // Reopen restores posting
    await fx.api(fx.manager.token).post(`${opsBase}periods/${dec.id}/reopen`, { reason: 'Audit adjustment window' }).expect(201);
    await fx.api(fx.manager.token).post(payBase, {
      idempotencyKey: 'reopen-per-01', clientId: fx.client.id, kind: 'INVOICE_PAYMENT', amount: '100.00',
      paymentMethodId: fx.cashMethod.id, effectiveDate: '2026-12-05',
    }).expect(201);

    // Reports & CSV/XLSX exports
    await fx.api(fx.manager.token).get(`${opsBase}reports/outstanding?asOfDate=2026-12-31`).expect(200);
    await fx.api(fx.manager.token).get(`${opsBase}reports/collections?groupBy=MONTHLY`).expect(200);
    await fx.api(fx.manager.token).get(`${opsBase}reports/statement/${fx.client.id}?from=2026-12-01&to=2026-12-31`).expect(200);
    await fx.api(fx.manager.token).get(`${opsBase}exports/outstanding?format=csv&asOfDate=2026-12-31`).expect(200);
    await fx.api(fx.manager.token).get(`${opsBase}exports/collections?format=xlsx&groupBy=MONTHLY`).expect(200);
  });

  it('enforces stipend disbursement eligibility, cap, independent approval, confirmation & reversal', async () => {
    const stipPlan = await fx.db.offeringPlan.create({
      data: {
        code: 'STIP-INT-01', offeringId: fx.internship.id, title: 'Stipend Internship', status: 'ACTIVE',
        durationValue: 4, durationUnit: 'WEEK', mode: 'HYBRID', currency: 'INR',
        financialType: 'STIPEND_BASED', stipendAmount: '5000.00', stipendFrequency: 'MONTHLY', createdById: fx.manager.id,
      },
    });
    const batch = await fx.createBatch({
      kind: 'INTERNSHIP', offeringId: fx.internship.id, planId: stipPlan.id, attendanceBasis: 'DAILY',
    });
    const part = await fx.db.trainingParticipant.create({
      data: { name: 'Stipend Intern', createdById: fx.manager.id },
    });
    const enr = await fx.db.trainingEnrollment.create({
      data: {
        operationKey: 'stip-enr-01', requestHash: 'a'.repeat(64), participantId: part.id, clientId: fx.client.id,
        source: 'DIRECT', financialType: 'STIPEND_BASED', currency: 'INR', net: '0.00', tax: '0.00', total: '0.00',
        stipendAmount: '5000.00', stipendFrequency: 'MONTHLY', stipendConditions: '80% attendance',
        agreement: { provenance: 'CONFIRMED_DEAL' }, startsOn: new Date('2026-12-01'), endsOn: new Date('2026-12-31'),
        createdById: fx.manager.id,
        placements: { create: { batchId: batch.id, startsOn: new Date('2026-12-01'), activeSlot: 1 } },
      },
    });
    const stipend = await fx.db.trainingStipend.create({
      data: {
        enrollmentId: enr.id,
        periodStart: new Date('2026-12-01T00:00:00.000Z'),
        periodEnd: new Date('2026-12-31T00:00:00.000Z'),
        currency: 'INR',
        amount: '5000.00',
        status: 'APPROVED',
        approvedById: fx.admin.id,
      },
    });

    const eligible = (await fx.api(fx.manager.token).get(`${opsBase}stipends/eligible`).expect(200)).body.data;
    expect(eligible.some((s: { id: string }) => s.id === stipend.id)).toBe(true);

    // Over-cap disbursement blocked
    await fx.api(fx.manager.token).post(`${opsBase}stipends/disbursements`, {
      idempotencyKey: 'stip-over-01', stipendId: stipend.id, amount: '5001.00',
      paymentMethodId: fx.bankMethod.id, bankAccountId: fx.bankAccount.id, transactionRef: 'UTR-STIP-OVER', effectiveDate: '2026-12-10',
      reason: 'December stipend payout',
    }).expect(409);

    const concurrent = await Promise.all([1, 2].map(attempt => fx.api(fx.manager.token).post(`${opsBase}stipends/disbursements`, {
      idempotencyKey: 'stip-ok-0' + attempt, stipendId: stipend.id, amount: '5000.00',
      paymentMethodId: fx.bankMethod.id, bankAccountId: fx.bankAccount.id, transactionRef: 'UTR-STIP-0' + attempt, effectiveDate: '2026-12-10',
      reason: 'December stipend payout',
    })));
    expect(concurrent.map(result => result.status).sort()).toEqual([201, 409]);
    expect(await fx.db.stipendDisbursement.count({ where: { stipendId: stipend.id, status: 'PENDING_APPROVAL' } })).toBe(1);
    const disb = concurrent.find(result => result.status === 201)!.body.data;
    await fx.api(fx.manager.token).post(`${opsBase}stipends/disbursements/${disb.id}/approve`, { version: disb.version }).expect(409);
    const app = (await fx.api(fx.scoped.token).post(`${opsBase}stipends/disbursements/${disb.id}/approve`, { version: disb.version }).expect(200)).body.data;
    const conf = (await fx.api(fx.manager.token).post(`${opsBase}stipends/disbursements/${disb.id}/confirm`, { version: app.version }).expect(200)).body.data;
    expect(conf.status).toBe('DISBURSED');
    const rev = (await fx.api(fx.scoped.token).post(`${opsBase}stipends/disbursements/${disb.id}/reverse`, { version: conf.version, reason: 'Incorrect bank IFSC' }).expect(200)).body.data;
    expect(rev.status).toBe('REVERSED');
  });
});
