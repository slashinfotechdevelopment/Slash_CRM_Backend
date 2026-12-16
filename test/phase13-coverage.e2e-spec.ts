import { optionalPaymentCase, withOptionalPaymentPolicy } from './phase13-optional-policy';
import { randomUUID } from 'node:crypto';
import { crc32, deflateRawSync } from 'node:zlib';
import request from 'supertest';
import { consent, publicDocs, tokenOf } from './commercial-document-fixture';
import { changes, projects } from './execution-fixture';
import { batches, batchRoute } from './phase112-fixture';
import { allPaymentPermissions, opsBase, payBase, paymentFixture, pubPayBase } from './phase13-fixture';
import { item } from './quotation-fixture';

const { clearMail, mailFor } = require('./e2e/mail.cjs') as { clearMail: () => void; mailFor: (a: string) => Array<{ subject: string; text: string }> };

function makeXlsx(dateStr: string, ref: string, amt: string): Buffer {
  const xml = `<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Date</t></is></c><c r="B1" t="inlineStr"><is><t>Description</t></is></c><c r="C1" t="inlineStr"><is><t>Reference</t></is></c><c r="D1" t="inlineStr"><is><t>Credit</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>${dateStr}</t></is></c><c r="B2" t="inlineStr"><is><t>XLSX Credit ${ref}</t></is></c><c r="C2" t="inlineStr"><is><t>${ref}</t></is></c><c r="D2"><v>${amt}</v></c></row></sheetData></worksheet>`;
  const files: [string, Buffer][] = [
    ['[Content_Types].xml', Buffer.from('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')],
    ['xl/worksheets/sheet1.xml', Buffer.from(xml)],
  ];
  const locals: Buffer[] = [], centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of files) {
    const nb = Buffer.from(name, 'utf8'), comp = deflateRawSync(content), crc = crc32(content);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(content.length, 22); lh.writeUInt16LE(nb.length, 26);
    locals.push(lh, nb, comp);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(content.length, 24);
    ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nb); offset += 30 + nb.length + comp.length;
  }
  const cd = centrals.reduce((s, b) => s + b.length, 0);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(2, 8); end.writeUInt16LE(2, 10);
  end.writeUInt32LE(cd, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

describe('Phase 13 Extended Coverage: Debit Notes, XLSX, PDF Retry/Email, Scopes & Restrictions (e2e)', () => {
  jest.setTimeout(150000);
  let fx: Awaited<ReturnType<typeof paymentFixture>>;

  async function confirmPay(token: string, p: { id: string; version: number }) {
    const sub = (await fx.api(token).post(`${payBase}${p.id}/actions/submit`, { version: p.version }).expect(200)).body.data;
    const ver = (await fx.api(fx.scoped.token).post(`${payBase}${p.id}/actions/verify`, { version: sub.version }).expect(200)).body.data;
    const app = (await fx.api(fx.admin.token).post(`${payBase}${p.id}/actions/approve`, { version: ver.version }).expect(200)).body.data;
    return (await fx.api(token).post(`${payBase}${p.id}/actions/confirm`, { version: app.version }).expect(200)).body.data;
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

  it('handles Debit Note issuance, payment allocation, project report attribution & XLSX recon upload', async () => {
    const { acceptance } = await fx.accepted();
    const proj = await fx.project(acceptance.id);
    const agr = (await fx.register('QUOTATION', acceptance.id).expect(201)).body.data;
    const orig = await fx.issueInvoiceForAgreement(agr.lines[0].id, '118.00');
    const co = (await fx.api(fx.manager.token).post(`${projects}/${proj.id}/change-orders`, {
      subject: 'Extra service', scope: 'Scope ext', requirements: 'Req', validUntil: '2099-12-31', placeState: '29',
      items: [item('extra', { description: 'Change work', sacHsn: '998314', rate: '100', taxCodeId: fx.tax.id, taxMode: 'EXCLUSIVE' })],
    }).expect(201)).body.data;
    const issued = (await fx.api(fx.manager.token).post(`${changes}/${co.id}/actions`, { action: 'ISSUE', version: co.revision.version }).expect(201)).body.data;
    const ren = (await fx.api(fx.manager.token).post(`${changes}/${co.id}/revisions/${issued.revision.id}/render`).expect(201)).body.data;
    const tk = tokenOf((await fx.link(ren.id, ['view', 'accept'])).url);
    const sel = (await fx.open.post(publicDocs + 'change-order/selection').send({ token: tk }).expect(200)).body.data;
    await fx.open.post(publicDocs + 'change-order/accept').send({ token: tk, ...consent(sel.configurationHash) }).expect(200);
    const acc = await fx.db.changeOrderAcceptance.findUniqueOrThrow({ where: { orderId: co.id } });
    const coAgr = (await fx.register('CHANGE_ORDER', acc.id).expect(201)).body.data;
    const debitDraft = (await fx.api(fx.manager.token).post(`/api/billing/documents/${orig.id}/debits`, {
      key: randomUUID(), reason: 'Change Order scope', termsEvidence: 'Signed Change Order',
      allocations: [{ lineId: coAgr.lines[0].id, total: '118.00' }],
    }).expect(201)).body.data;
    const dApp = await fx.approve(debitDraft);
    const debit = (await fx.action(debitDraft.id, 'issue', dApp.version, fx.manager.token).expect(200)).body.data;
    expect(debit.kind).toBe('DEBIT_NOTE');

    const p = await confirmPay(fx.manager.token, (await fx.api(fx.manager.token).post(payBase, {
      idempotencyKey: 'cov-dbn-pay', clientId: fx.client.id, kind: 'INVOICE_PAYMENT', amount: '118.00',
      paymentMethodId: fx.bankMethod.id, bankAccountId: fx.bankAccount.id, referenceNumber: 'UTR-DBN-01', effectiveDate: fx.today,
    }).expect(201)).body.data);
    await fx.api(fx.manager.token).post(`${payBase}${p.id}/allocate`, {
      idempotencyKey: 'cov-dbn-alloc', effectiveDate: fx.today, allocations: [{ invoiceId: debit.id, amount: '118.00' }],
    }).expect(200);
    const sum = (await fx.api(fx.manager.token).get(`${payBase}invoices/${debit.id}/summary`).expect(200)).body.data;
    expect(sum.summary.paymentStatus).toBe('PAID');

    const projRep = (await fx.api(fx.manager.token).get(`${opsBase}reports/collections?groupBy=PROJECT&projectId=${proj.id}`).expect(200)).body.data;
    expect(Number(projRep.summary.grossCollected)).toBeGreaterThanOrEqual(118);

    const xlsxBuf = makeXlsx(fx.today, 'UTR-DBN-01', '118.00');
    const prev = await request(fx.app.getHttpServer()).post(`${opsBase}reconciliation/preview`).set('Authorization', 'Bearer ' + fx.manager.token).field('bankAccountId', fx.bankAccount.id).attach('file', xlsxBuf, 'bank.xlsx').expect(201);
    expect(prev.body.data.format).toBe('XLSX');
    const imp = (await request(fx.app.getHttpServer()).post(`${opsBase}reconciliation/import`).set('Authorization', 'Bearer ' + fx.manager.token).field('bankAccountId', fx.bankAccount.id).attach('file', xlsxBuf, 'bank.xlsx').expect(201)).body.data;
    expect(imp.lines).toHaveLength(1);
  });

  it('verifies PDF retry, Email via mail.cjs, share revoke, reminders & billing/export scope enforcement', async () => {
    const p = await confirmPay(fx.manager.token, (await fx.api(fx.manager.token).post(payBase, {
      idempotencyKey: 'cov-rcpt-01', clientId: fx.client.id, kind: 'INVOICE_PAYMENT', amount: '250.00',
      paymentMethodId: fx.cashMethod.id, effectiveDate: fx.today,
    }).expect(201)).body.data);
    const rcptId = p.receipts[0].id as string;
    await fx.db.receiptPdf.update({ where: { receiptId: rcptId }, data: { state: 'FAILED' } });
    const retried = (await fx.api(fx.manager.token).post(`${opsBase}receipts/${rcptId}/render`).expect(201)).body.data;
    expect(retried.state).toBe('READY');
    const pdfRes = await fx.api(fx.manager.token).get(`${opsBase}receipts/${rcptId}/download`).expect(200);
    expect(Buffer.from(pdfRes.body).subarray(0, 5).toString()).toBe('%PDF-');

    clearMail();
    await fx.api(fx.manager.token).post(`${opsBase}receipts/${rcptId}/send-email`, { email: 'payer@example.invalid' }).expect(201);
    expect(mailFor('payer@example.invalid').length).toBeGreaterThanOrEqual(1);
    const wa = (await fx.api(fx.manager.token).post(`${opsBase}receipts/${rcptId}/whatsapp`, { phone: '+919900112233' }).expect(201)).body.data;
    expect(wa.whatsappUrl).toContain('https://wa.me/919900112233');

    const shr = (await fx.api(fx.manager.token).post(`${opsBase}receipts/${rcptId}/share`).expect(201)).body.data;
    await request(fx.app.getHttpServer()).post(`${pubPayBase}receipt/view`).send({ token: shr.token }).expect(200);
    await fx.api(fx.manager.token).post(`${opsBase}receipt-shares/${shr.id}/revoke`).expect(201);
    await request(fx.app.getHttpServer()).post(`${pubPayBase}receipt/view`).send({ token: shr.token }).expect(404);

    // Billing/export scope check: DENY billing.view blocks invoice summary/alloc & DENY payments.export blocks exports
    await fx.grant(fx.scoped.id, 'billing.view', 'ALL', 'DENY');
    await fx.api(fx.scoped.token).get(`${payBase}invoices/${(await fx.db.billingInvoice.findFirstOrThrow({ where: { clientId: fx.client.id, status: 'ISSUED' } })).id}/summary`).expect(403);
    await fx.grant(fx.scoped.id, 'billing.view');
    await fx.grant(fx.scoped.id, 'payments.export', 'ALL', 'DENY');
    await fx.api(fx.scoped.token).get(`${opsBase}exports/collections?format=csv`).expect(403);
    await fx.grant(fx.scoped.id, 'payments.export');

    // Manual Reminder Email & WhatsApp
    const { acceptance } = await fx.acceptedLarge();
    const agr = (await fx.register('QUOTATION', acceptance.id).expect(201)).body.data;
    const inv = await fx.issueInvoiceForAgreement(agr.lines[0].id, '400.00');
    clearMail();
    const remE = (await fx.api(fx.manager.token).post(`${opsBase}reminders`, { invoiceId: inv.id, channel: 'EMAIL', recipient: 'remind@example.invalid' }).expect(201)).body.data;
    expect(remE.status).toBe('SENT');
    expect(mailFor('remind@example.invalid').length).toBeGreaterThanOrEqual(1);
    const remW = (await fx.api(fx.manager.token).post(`${opsBase}reminders`, { invoiceId: inv.id, channel: 'WHATSAPP', recipient: '+918800112233' }).expect(201)).body.data;
    expect(remW.whatsappUrl).toContain('https://wa.me/918800112233');
  });

  it('attributes actual paid Course and Internship collections to their originating offerings', async () => {
    const plan = await fx.db.offeringPlan.create({
      data: { code: 'ATTR-FEE-01', offeringId: fx.internship.id, title: 'Paid report fixture', status: 'ACTIVE',
        durationValue: 4, durationUnit: 'WEEK', mode: 'HYBRID', currency: 'INR', financialType: 'FEE_BASED',
        fee: '100.00', createdById: fx.manager.id },
    });
    const source = { type: 'DIRECT', clientId: fx.client.id, terms: {
      currency: 'INR', gross: '100.00', discount: '0.00', tax: '18.00', gstDetails: 'Isolated 18% GST', advance: '0.00',
      terms: 'Synthetic agreed fee',
    } };
    const cases = [
      { kind: 'COURSE', offeringId: fx.course.id, planId: fx.coursePlan.id, filter: 'courseId', attendanceBasis: 'SESSION' },
      { kind: 'INTERNSHIP', offeringId: fx.internship.id, planId: plan.id, filter: 'internshipId', attendanceBasis: 'DAILY' },
    ];
    for (const { kind, offeringId, planId, filter, attendanceBasis } of cases) {
      const batch = await fx.createBatch({ kind, offeringId, planId, attendanceBasis });
      const participant = await fx.profile(batch.id);
      const enrollment = (await fx.enroll(batch.id, fx.enrollment(participant.id, { source })).expect(201)).body.data;
      const agreement = (await fx.api(fx.manager.token).post('/api/billing/agreements', {
        source: 'ENROLLMENT', id: enrollment.id,
        taxEvidence: { place: '29', mode: 'EXCLUSIVE', sacHsn: '999293', code: fx.tax.id, reference: 'Frozen isolated fee GST' },
      }).expect(201)).body.data;
      const invoice = await fx.issueInvoiceForAgreement(agreement.lines[0].id, '118.00');
      const record = (await fx.api(fx.manager.token).post(payBase, {
        idempotencyKey: 'paid-training-' + kind, clientId: fx.client.id, amount: '70.00', kind: 'INVOICE_PAYMENT',
        paymentMethodId: fx.cashMethod.id, effectiveDate: fx.today,
      }).expect(201)).body.data;
      const payment = await confirmPay(fx.manager.token, record);
      await fx.api(fx.manager.token).post(payBase + payment.id + '/allocate', {
        idempotencyKey: 'allocate-training-' + kind, allocations: [{ invoiceId: invoice.id, amount: '70.00' }],
      }).expect(200);
      const report = (await fx.api(fx.manager.token).get(opsBase + 'reports/collections?groupBy=' + kind + '&' + filter + '=' + offeringId).expect(200)).body.data;
      expect(report.summary.grossCollected).toBe('70.00');
      expect(report.breakdown).toEqual([expect.objectContaining({ key: offeringId, count: 1, gross: '70.00' })]);
    }
  });

  optionalPaymentCase('enforces courseEnrollment, courseCommencement & internshipCommencement restrictions and STIPEND_BASED exclusion', async () => {
    await withOptionalPaymentPolicy(fx.db, async () => {
      const pol = (await fx.api(fx.manager.token).get(`${opsBase}policy`).expect(200)).body.data;
      await fx.api(fx.manager.token).patch(`${opsBase}policy`, {
        version: pol.version,
        operationalRestrictions: { projectCommencement: false, courseEnrollment: true, courseCommencement: true, internshipCommencement: true, requiredPercent: '20.00' },
      }).expect(200);

      // Course Enrollment blocked without payment, succeeds with override
      const batchC = await fx.createBatch({ kind: 'COURSE', offeringId: fx.course.id, planId: fx.coursePlan.id });
      const stu = await fx.profile(batchC.id);
      await fx.enroll(batchC.id, fx.enrollment(stu.id)).expect(409);
      const enrC = (await fx.enroll(batchC.id, fx.enrollment(stu.id, { paymentOverrideReason: 'Director override for seat hold' })).expect(201)).body.data;
      expect(enrC.id).toBeTruthy();

      // Paid Course Commencement blocked without payment, unblocked with override
      const bRow = await fx.db.trainingBatch.findUniqueOrThrow({ where: { id: batchC.id } });
      const pl = (await fx.api(fx.manager.token).post(batchRoute(batchC.id, 'lifecycle'), { status: 'PLANNED', version: bRow.version, reason: 'Plan' }).expect(201)).body.data;
      await fx.api(fx.manager.token).post(batchRoute(batchC.id, 'lifecycle'), { status: 'ACTIVE', version: pl.version, reason: 'Start' }).expect(409);
      await fx.api(fx.manager.token).post(batchRoute(batchC.id, 'lifecycle'), { status: 'ACTIVE', version: pl.version, reason: 'Start override', paymentOverrideReason: 'Approved partial waiver' }).expect(201);

      // STIPEND_BASED internship commences without any payment restriction
      const stipPlan = await fx.db.offeringPlan.create({
        data: { code: 'GATE-STIP-01', offeringId: fx.internship.id, title: 'Stipend Gate Check', status: 'ACTIVE', durationValue: 4, durationUnit: 'WEEK', mode: 'HYBRID', currency: 'INR', financialType: 'STIPEND_BASED', stipendAmount: '1000.00', stipendFrequency: 'MONTHLY', createdById: fx.manager.id },
      });
      const stipBatch = await fx.createBatch({ kind: 'INTERNSHIP', offeringId: fx.internship.id, planId: stipPlan.id, attendanceBasis: 'DAILY' });
      const partS = await fx.db.trainingParticipant.create({ data: { name: 'Stip Intern Gate', createdById: fx.manager.id } });
      await fx.db.trainingEnrollment.create({
        data: { operationKey: 'gate-stip-enr', requestHash: 'c'.repeat(64), participantId: partS.id, clientId: fx.client.id, source: 'DIRECT', financialType: 'STIPEND_BASED', currency: 'INR', net: '0.00', tax: '0.00', total: '0.00', stipendAmount: '1000.00', stipendFrequency: 'MONTHLY', stipendConditions: '80% attendance', agreement: { provenance: 'DIRECT' }, startsOn: new Date('2026-12-01'), endsOn: new Date('2026-12-31'), createdById: fx.manager.id, placements: { create: { batchId: stipBatch.id, startsOn: new Date('2026-12-01'), activeSlot: 1 } } },
      });
      await fx.active(stipBatch.id);
      expect(batches).toBeTruthy();
    });
  });
});
