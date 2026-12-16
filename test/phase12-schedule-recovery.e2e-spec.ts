import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { billing, billingFixture, docs } from './phase12-fixture';
import { projects } from './execution-fixture';
import { relativeDay } from './phase112-fixture';

describe('Phase 12 schedules and milestone obligations', () => {
  let f: Awaited<ReturnType<typeof billingFixture>>;
  beforeAll(async () => { f = await billingFixture(); }, 65000);
  afterAll(async () => { await f?.app.close(); });

  it('retains a failed milestone occurrence and generates it after approved completion', async () => {
    const { acceptance } = await f.accepted();
    const project = await f.project(acceptance.id);
    const agreement = (await f.register('QUOTATION', acceptance.id).expect(201)).body.data;
    const line = agreement.lines[0].id;
    const prefix = projects + '/' + project.id + '/milestones';
    const milestone = (await f.api().post(prefix).send({ name: 'Billing handoff' }).expect(201)).body.data;
    const schedule = (await f.api().post(billing + 'schedules').send({ agreementId: agreement.id, method: 'MILESTONE',
      kind: 'INVOICE', milestoneId: milestone.id, place: '29', addressId: f.address.id, start: f.today,
      allocations: [{ lineId: line, total: '59.00' }] }).expect(201)).body.data;
    const generate = billing + 'schedules/' + schedule.id + '/generate';
    await f.api().post(generate).send({}).expect(409);
    const waiting = await f.prisma.billingOccurrence.findFirstOrThrow({ where: { scheduleId: schedule.id } });
    expect(waiting).toMatchObject({ attempts: 1, invoiceId: null, lastFailure: 'DRAFT_GENERATION_FAILED' });
    await f.api().patch(prefix + '/' + milestone.id).send({ name: milestone.name, version: milestone.version, status: 'COMPLETED' }).expect(200);
    const created = (await f.api().post(generate).send({}).expect(201)).body.data;
    expect(created).toMatchObject({ status: 'DRAFT', number: null, financial: { milestone: { id: milestone.id } } });
    await f.api().post(docs.slice(0, -1)).send(f.input(line, '59.00', { method: 'MILESTONE', milestoneId: milestone.id })).expect(409);
    expect(await f.prisma.billingOccurrence.findUniqueOrThrow({ where: { id: waiting.id } }))
      .toMatchObject({ attempts: 2, invoiceId: created.id, lastFailure: null });
  }, 70000);

  it('recovers a missed occurrence across scheduler initialization without regenerating an earlier draft', async () => {
    const { acceptance } = await f.accepted();
    const agreement = (await f.register('QUOTATION', acceptance.id).expect(201)).body.data;
    const schedule = (await f.api().post(billing + 'schedules').send({ agreementId: agreement.id, method: 'RECURRING',
      kind: 'INVOICE', place: '29', addressId: f.address.id, start: relativeDay(-1), end: f.today, frequency: 'DAY',
      allocations: [{ lineId: agreement.lines[0].id, total: '59.00' }] }).expect(201)).body.data;
    const generate = billing + 'schedules/' + schedule.id + '/generate';
    const prior = (await f.api().post(generate).send({}).expect(201)).body.data;
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const worker = module.createNestApplication({ logger: false });
    const old = process.env.SLASH_BILLING_AUTOGENERATE;
    process.env.SLASH_BILLING_AUTOGENERATE = '1';
    try {
      await worker.init();
      let count = 0;
      for (let i = 0; i < 40; i++) {
        count = await f.prisma.billingOccurrence.count({ where: { scheduleId: schedule.id, invoiceId: { not: null } } });
        if (count === 2) break;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      expect(count).toBe(2);
    } finally {
      if (old === undefined) delete process.env.SLASH_BILLING_AUTOGENERATE;
      else process.env.SLASH_BILLING_AUTOGENERATE = old;
      await worker.close();
    }
    const occurrences = await f.prisma.billingOccurrence.findMany({ where: { scheduleId: schedule.id },
      include: { invoice: true }, orderBy: { dueOn: 'asc' } });
    expect(occurrences).toHaveLength(2);
    expect(occurrences.every(row => row.attempts === 1 && row.invoice?.status === 'DRAFT' && !row.invoice.number)).toBe(true);
    expect(occurrences[0].invoiceId).toBe(prior.id);
  }, 80000);
});
