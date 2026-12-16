import { optionalPaymentCase, withOptionalPaymentPolicy } from './phase13-optional-policy';
import { batchRoute } from './phase112-fixture';
import { allPaymentPermissions, opsBase, payBase, paymentFixture } from './phase13-fixture';
import { item } from './quotation-fixture';

describe('Phase 13 targeted training commencement', () => {
  jest.setTimeout(120000);
  let fx: Awaited<ReturnType<typeof paymentFixture>>;
  const policy = opsBase + 'policy';
  const taxEvidence = { place: '29', mode: 'EXCLUSIVE', sacHsn: '999293', reference: 'Frozen isolated training fee' };

  beforeAll(async () => {
    fx = await paymentFixture();
    for (const perm of allPaymentPermissions) {
      await fx.grant(fx.manager.id, perm);
      await fx.grant(fx.scoped.id, perm);
      await fx.grant(fx.admin.id, perm);
    }
    await fx.grant(fx.scoped.id, 'execution_training.manage', 'DEPARTMENT');
    await fx.grant(fx.scoped.id, 'payments.override_restriction', 'ALL', 'DENY');
  });
  afterAll(async () => { await fx?.close(); });

  async function configure(enabled: boolean) {
    const api = fx.api(fx.manager.token);
    const current = (await api.get(policy).expect(200)).body.data;
    await api.patch(policy, { version: current.version, operationalRestrictions: {
      projectCommencement: false, courseEnrollment: false, courseCommencement: enabled,
      internshipCommencement: enabled, requiredPercent: '50.00',
    } }).expect(200);
  }

  async function batchFor(kind: 'COURSE' | 'INTERNSHIP', planId?: string) {
    return fx.createBatch({
      kind, offeringId: kind === 'COURSE' ? fx.course.id : fx.internship.id,
      planId: planId ?? fx.coursePlan.id, attendanceBasis: kind === 'COURSE' ? 'SESSION' : 'DAILY',
    });
  }

  async function planBatch(batchId: string) {
    const row = await fx.db.trainingBatch.findUniqueOrThrow({ where: { id: batchId } });
    return (await fx.api(fx.manager.token).post(batchRoute(batchId, 'lifecycle'), {
      status: 'PLANNED', version: row.version, reason: 'Isolated planning',
    }).expect(201)).body.data;
  }

  const start = (batch: { id: string; version: number }, paymentOverrideReason?: string, token?: string) =>
    fx.api(token ?? fx.manager.token).post(batchRoute(batch.id, 'lifecycle'), {
      status: 'ACTIVE', version: batch.version, date: fx.today, reason: 'Isolated commencement', paymentOverrideReason,
    });

  async function payLine(line: { id: string; total: unknown }, key: string, amount = String(line.total)) {
    const manager = fx.api(fx.manager.token);
    const invoice = await fx.issueInvoiceForAgreement(line.id, String(line.total));
    const draft = (await manager.post(payBase, {
      idempotencyKey: 'final-training-payment-' + key, clientId: fx.client.id, kind: 'INVOICE_PAYMENT',
      paymentMethodId: fx.cashMethod.id, amount, effectiveDate: fx.today,
    }).expect(201)).body.data;
    const action = (token: string, act: string, version: number) =>
      fx.api(token).post(payBase + draft.id + '/actions/' + act, { version }).expect(200);
    const sub = (await action(fx.manager.token, 'submit', draft.version)).body.data;
    const ver = (await action(fx.scoped.token, 'verify', sub.version)).body.data;
    const app = (await action(fx.admin.token, 'approve', ver.version)).body.data;
    await action(fx.manager.token, 'confirm', app.version);
    await manager.post(payBase + draft.id + '/allocate', {
      idempotencyKey: 'final-training-allocation-' + key, effectiveDate: fx.today, allocations: [{ invoiceId: invoice.id, amount }],
    }).expect(200);
  }

  const enroll = async (batchId: string, source?: object) => {
    const participant = await fx.profile(batchId);
    return (await fx.enroll(batchId, fx.enrollment(participant.id, source ? { source } : {})).expect(201)).body.data;
  };

  function internshipPlan(financialType: 'FREE' | 'FEE_BASED') {
    return fx.db.offeringPlan.create({
      data: { code: 'FINAL-TRAINING-' + financialType, offeringId: fx.internship.id, title: 'Isolated ' + financialType,
        status: 'ACTIVE', durationValue: 4, durationUnit: 'WEEK', mode: 'HYBRID', currency: 'INR', financialType,
        ...(financialType === 'FEE_BASED' ? { fee: '100.00' } : {}), createdById: fx.manager.id },
    });
  }

  optionalPaymentCase('allocates accepted quotation payments once across paid Course and fee-based Internship enrollments', async () => {
    await withOptionalPaymentPolicy(fx.db, async () => {
      await configure(true);
      const internship = await internshipPlan('FEE_BASED');
      const quoteFields = { source: 'CATALOG', sacHsn: '999293', taxCodeId: fx.tax.id, taxMode: 'EXCLUSIVE', discount: null };
      const { acceptance } = await fx.acceptQuote({ items: [
        item('final-course-paid', { ...quoteFields, offeringId: fx.course.id, planId: fx.coursePlan.id }),
        item('final-internship-unpaid', { ...quoteFields, offeringId: fx.internship.id, planId: internship.id }),
      ] });
      const agreement = (await fx.register('QUOTATION', acceptance.id).expect(201)).body.data;
      expect(agreement.enrollmentId).toBeNull();
      const lineByKey = (key: string) => agreement.lines.find((line: { lineKey: string }) => line.lineKey === key);
      await payLine(lineByKey('final-course-paid'), 'quotation-course');
      const course = await batchFor('COURSE');
      const fee = await batchFor('INTERNSHIP', internship.id);
      await enroll(course.id, { type: 'ACCEPTED_QUOTATION', acceptanceId: acceptance.id, lineKey: 'final-course-paid' });
      await enroll(fee.id, { type: 'ACCEPTED_QUOTATION', acceptanceId: acceptance.id, lineKey: 'final-internship-unpaid' });
      await start(await planBatch(course.id)).expect(201);
      const pendingFee = await planBatch(fee.id);
      await start(pendingFee).expect(409);
      await payLine(lineByKey('final-internship-unpaid'), 'quotation-internship');
      await start(pendingFee).expect(201);
    });
  });

  optionalPaymentCase('applies Deal and direct enrollment thresholds and audits authorized overrides', async () => {
    await withOptionalPaymentPolicy(fx.db, async () => {
      await configure(true);
      const deal = await fx.confirmed();
      const agreement = (await fx.api(fx.manager.token).post('/api/billing/agreements', {
        source: 'DEAL', id: deal.id, taxEvidence: { ...taxEvidence, code: fx.tax.id },
      }).expect(201)).body.data;
      const dealBatch = await batchFor('COURSE');
      await enroll(dealBatch.id, { type: 'DEAL', dealId: deal.id });
      const dealPlanned = await planBatch(dealBatch.id);
      await start(dealPlanned).expect(409);
      await payLine(agreement.lines[0], 'confirmed-deal');
      await start(dealPlanned).expect(201);

      const direct = await batchFor('COURSE');
      const directEnrollment = await enroll(direct.id, { type: 'DIRECT', clientId: fx.client.id, terms: {
        currency: 'INR', gross: '100.00', discount: '0.00', tax: '18.00', gstDetails: 'Isolated 18% GST',
        advance: '0.00', terms: 'Synthetic direct fee',
      } });
      const directAgreement = (await fx.api(fx.manager.token).post('/api/billing/agreements', {
        source: 'ENROLLMENT', id: directEnrollment.id, taxEvidence: { ...taxEvidence, code: fx.tax.id },
      }).expect(201)).body.data;
      await payLine(directAgreement.lines[0], 'direct-insufficient', '1.00');
      const directPlanned = await planBatch(direct.id);
      await start(directPlanned).expect(409);
      await start(directPlanned, '   ').expect(409);
      await start(directPlanned, 'Isolated override denied', fx.scoped.token).expect(403);
      await start(directPlanned, 'Approved isolated waiver').expect(201);
      const override = await fx.db.operationalPaymentOverride.findFirstOrThrow({ where: { entityId: directEnrollment.id } });
      expect(override).toMatchObject({ actorId: fx.manager.id, agreementId: directAgreement.id, reason: '[COURSE_COMMENCEMENT] Approved isolated waiver' });
      expect(await fx.db.auditLog.count({ where: { entityId: directEnrollment.id, module: 'payments',
        newValues: { path: '$.event', equals: 'OPERATIONAL_PAYMENT_OVERRIDE' } } })).toBe(1);
    });
  });

  optionalPaymentCase('preserves free and disabled-gate commencement', async () => {
    await withOptionalPaymentPolicy(fx.db, async () => {
      await configure(true);
      const free = await internshipPlan('FREE');
      const batch = await batchFor('INTERNSHIP', free.id);
      await enroll(batch.id, { type: 'DIRECT', clientId: fx.client.id, terms: {
        currency: 'INR', gross: '0', discount: '0', tax: '0', advance: '0', terms: 'Free test internship',
      } });
      await start(await planBatch(batch.id)).expect(201);

      const unpaid = await batchFor('COURSE');
      await enroll(unpaid.id);
      const planned = await planBatch(unpaid.id);
      await start(planned).expect(409);
      await configure(false);
      await start(planned).expect(201);
    });
  });
});
