import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { createTaskTestUser } from './e2e/session-fixtures';
import { allPaymentPermissions, opsBase, payBase, paymentFixture } from './phase13-fixture';

describe('Phase 13 targeted bank reconciliation', () => {
  jest.setTimeout(120000);
  let fx: Awaited<ReturnType<typeof paymentFixture>>;
  let limited: Awaited<ReturnType<typeof createTaskTestUser>>;
  const recon = opsBase + 'reconciliation/';

  beforeAll(async () => {
    fx = await paymentFixture();
    for (const perm of allPaymentPermissions) {
      await fx.grant(fx.manager.id, perm);
      await fx.grant(fx.scoped.id, perm);
      await fx.grant(fx.admin.id, perm);
    }
    await fx.grant(fx.scoped.id, 'execution_training.view');
    limited = await createTaskTestUser(fx.db, fx.app.get(JwtService), 'FINAL_RECON', 'EMPLOYEE', fx.departmentId);
    for (const permission of ['clients.view', 'payments.view', 'execution_training.view']) await fx.grant(limited.id, permission);
    await fx.grant(limited.id, 'payments.reconcile', 'OWN');
  });
  afterAll(async () => { await fx?.close(); });

  async function importDebit(ref: string, amount: string, name: string) {
    const data = ['Date,Description,Reference,Credit,Debit', ['2026-12-05', name, ref, '', amount].join(',')].join('\n');
    return (await request(fx.app.getHttpServer()).post(recon + 'import')
      .set('Authorization', 'Bearer ' + fx.manager.token).field('bankAccountId', fx.bankAccount.id)
      .attach('file', Buffer.from(data), name + '.csv').expect(201)).body.data;
  }

  it('matches, unmatches and rematches confirmed stipends with an active-placement scope and overmatch protection', async () => {
    const plan = await fx.db.offeringPlan.create({
      data: { code: 'FINAL-RECON-STIP', offeringId: fx.internship.id, title: 'Isolated stipend', status: 'ACTIVE',
        durationValue: 4, durationUnit: 'WEEK', mode: 'HYBRID', currency: 'INR', financialType: 'STIPEND_BASED',
        stipendAmount: '1000.00', stipendFrequency: 'MONTHLY', createdById: fx.manager.id },
    });
    const batch = { kind: 'INTERNSHIP', offeringId: fx.internship.id, planId: plan.id, attendanceBasis: 'DAILY' };
    const original = await fx.createBatch(batch);
    await fx.db.trainingBatch.update({ where: { id: original.id }, data: { createdById: limited.id } });
    const transferred = await fx.createBatch(batch);
    const participant = await fx.profile(original.id, 'Isolated stipend participant');
    const enrollment = await fx.db.trainingEnrollment.create({
      data: {
        operationKey: 'final-recon-enrollment', requestHash: 'a'.repeat(64), participantId: participant.id, clientId: fx.client.id,
        source: 'DIRECT', financialType: 'STIPEND_BASED', currency: 'INR', net: '0.00', tax: '0.00', total: '0.00',
        stipendAmount: '1000.00', stipendFrequency: 'MONTHLY', stipendConditions: '80% attendance',
        agreement: { provenance: 'DIRECT' }, startsOn: new Date('2026-12-01'), endsOn: new Date('2026-12-31'), createdById: fx.manager.id,
        placements: { create: { batchId: original.id, startsOn: new Date('2026-12-01'), activeSlot: 1 } },
      },
    });
    const stipend = await fx.db.trainingStipend.create({
      data: { enrollmentId: enrollment.id, periodStart: new Date('2026-12-01'), periodEnd: new Date('2026-12-31'),
        currency: 'INR', amount: '1000.00', status: 'APPROVED', approvedById: fx.admin.id },
    });
    const manager = fx.api(fx.manager.token);
    const path = opsBase + 'stipends/disbursements';
    const reference = 'UTR-FINAL-STIP';
    const payout = (await manager.post(path, {
      idempotencyKey: 'final-stipend-disbursement', stipendId: stipend.id, amount: '1000.00',
      paymentMethodId: fx.bankMethod.id, bankAccountId: fx.bankAccount.id, transactionRef: reference,
      effectiveDate: '2026-12-05', reason: 'Isolated stipend reconciliation',
    }).expect(201)).body.data;
    const approved = (await fx.api(fx.scoped.token).post(path + '/' + payout.id + '/approve', { version: payout.version }).expect(200)).body.data;
    await manager.post(path + '/' + payout.id + '/confirm', { version: approved.version }).expect(200);
    const imported = await importDebit(reference, '1000.00', 'stipend-settlement');
    const competing = await importDebit(reference, '1000.00', 'stipend-duplicate-settlement');
    const suggest = (token: string, id: string) => fx.api(token).get(recon + 'suggestions?importId=' + id).expect(200);
    const expected = expect.objectContaining({ targetKind: 'STIPEND_DISBURSEMENT', targetId: payout.id });
    expect((await suggest(limited.token, imported.id)).body.data[0].suggestions).toContainEqual(expected);
    const match = (token: string, lineId: string, key: string, amount: string) => fx.api(token).post(recon + 'match', {
      idempotencyKey: key, matches: [{ statementLineId: lineId, targetKind: 'STIPEND_DISBURSEMENT', targetId: payout.id, matchedAmount: amount, feeAmount: '0' }],
    });
    const partial = (await match(limited.token, imported.lines[0].id, 'stipend-partial', '400.00').expect(201)).body.data[0];
    expect((await fx.db.bankStatementLine.findUniqueOrThrow({ where: { id: imported.lines[0].id } })).status).toBe('PARTIAL');
    await fx.db.$transaction(async tx => {
      await tx.trainingPlacement.updateMany({
        where: { enrollmentId: enrollment.id, activeSlot: 1 }, data: { activeSlot: null, endsOn: new Date('2026-12-04') },
      });
      await tx.trainingPlacement.create({
        data: { enrollmentId: enrollment.id, participantId: participant.id, batchId: transferred.id, startsOn: new Date('2026-12-05') },
      });
    });
    expect((await suggest(limited.token, competing.id)).body.data[0].suggestions).not.toContainEqual(expected);
    expect((await suggest(fx.manager.token, competing.id)).body.data[0].suggestions).toContainEqual(expected);
    await match(limited.token, imported.lines[0].id, 'stipend-denied', '600.00').expect(404);
    const unmatch = (token: string, id: string) => fx.api(token).post(recon + 'matches/' + id + '/unmatch', { reason: 'Isolated re-match' });
    await unmatch(limited.token, partial.id).expect(404);
    const race = await Promise.all([
      match(fx.manager.token, imported.lines[0].id, 'stipend-race-a', '600.00'),
      match(fx.manager.token, competing.lines[0].id, 'stipend-race-b', '600.00'),
    ]);
    expect(race.map(result => result.status).sort()).toEqual([201, 409]);
    const winner = race.find(result => result.status === 201)!.body.data[0];
    await unmatch(fx.manager.token, winner.id).expect(201);
    await unmatch(fx.manager.token, partial.id).expect(201);
    await match(fx.manager.token, imported.lines[0].id, 'stipend-rematched', '1000.00').expect(201);
    expect(await fx.db.bankStatementLine.findUniqueOrThrow({ where: { id: imported.lines[0].id } }))
      .toMatchObject({ status: 'RECONCILED' });
  });

  it('still matches and unmatches disbursed customer refunds', async () => {
    const manager = fx.api(fx.manager.token);
    const p = (await manager.post(payBase, { idempotencyKey: 'final-refund-payment', clientId: fx.client.id,
      kind: 'INVOICE_PAYMENT', paymentMethodId: fx.cashMethod.id, amount: '80.00', effectiveDate: '2026-12-05',
    }).expect(201)).body.data;
    const sub = (await manager.post(payBase + p.id + '/actions/submit', { version: p.version }).expect(200)).body.data;
    const verified = (await fx.api(fx.scoped.token).post(payBase + p.id + '/actions/verify', { version: sub.version }).expect(200)).body.data;
    const approved = (await fx.api(fx.admin.token).post(payBase + p.id + '/actions/approve', { version: verified.version }).expect(200)).body.data;
    await manager.post(payBase + p.id + '/actions/confirm', { version: approved.version }).expect(200);
    const reference = 'UTR-FINAL-REFUND';
    const rf = (await manager.post(opsBase + 'payments/' + p.id + '/refunds', { idempotencyKey: 'final-recon-refund',
      amount: '40.00', effectiveDate: '2026-12-05', reason: 'Isolated refund reconciliation',
      paymentMethodId: fx.bankMethod.id, bankAccountId: fx.bankAccount.id, transactionRef: reference,
    }).expect(201)).body.data;
    const app = (await fx.api(fx.scoped.token).post(opsBase + 'refunds/' + rf.id + '/decision/approve', { version: rf.version }).expect(200)).body.data;
    await manager.post(opsBase + 'refunds/' + rf.id + '/disburse', { version: app.version, transactionRef: reference }).expect(200);
    const imported = await importDebit(reference, '40.00', 'refund-settlement');
    const matched = (await manager.post(recon + 'match', { matches: [{
      statementLineId: imported.lines[0].id, targetKind: 'PAYMENT_REFUND', targetId: rf.id, matchedAmount: '40.00',
    }] }).expect(201)).body.data[0];
    await manager.post(recon + 'matches/' + matched.id + '/unmatch', { reason: 'Isolated check' }).expect(201);
  });
});
