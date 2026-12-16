import { ConflictException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { BillingSchedule } from '../../../generated/prisma/client';
import { BillingKind, BillingMethod } from '../../../generated/prisma/enums';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { D, fixed, rounded } from '../../quotations/utils/quotation-calculation.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { previewDay } from '../../settings/documents/services/document-numbering.service';
import { bad, checkVersion, choice, dateOnly, decimal, idText, integer, object, pageNumbers } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { BillingAccessService, billingAudit, billingLock, p } from './billing-access.service';
import { activeBilling, BillingDraftsService, readDraft } from './billing-drafts.service';
import { BillingMilestonesService } from './billing-milestones.service';
import { boundary, daysAfter, isoDay, occurrenceDates, recurrenceUnits } from '../utils/billing-recurrence.util';
import { available, json, money, statutory } from '../utils/billing-values.util';

type Line = { lineId: string; total: string };
type Configuration = { addressId: string | null; place: string; dueDays: number; allocations: Line[]; dates: string[]; milestoneId?: string | null };

@Injectable()
export class BillingSchedulesService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private pending?: Promise<void>;
  private stopping = false;
  private readonly logger = new Logger("BillingSchedules");
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: BillingAccessService, private readonly drafts: BillingDraftsService, private readonly milestones: BillingMilestonesService) {}

  onModuleInit() {
    if (process.env.SLASH_BILLING_AUTOGENERATE !== '1') return;
    this.timer = setInterval(() => this.wake(), 60_000);
    this.timer.unref();
    this.wake();
  }

  onModuleDestroy() { return this.stopAcquiring(); }

  async stopAcquiring() {
    this.stopping = true;
    clearInterval(this.timer);
    await this.pending;
  }

  private wake() {
    if (this.stopping || this.pending) return;
    this.pending = this.tick().finally(() => { this.pending = undefined; });
  }

  create(actor: Actor, input: unknown) {
    const body = object(input, ['agreementId', 'method', 'kind', 'addressId', 'place', 'start', 'end',
      'frequency', 'interval', 'dueDays', 'allocations', 'milestoneId']);
    const id = idText(body.agreementId);
    const method = choice(body.method, Object.values(BillingMethod).filter(x => x !== 'HOURLY'), 'billing method');
    const kind = choice(body.kind, [BillingKind.INVOICE, BillingKind.BILL_OF_SUPPLY, BillingKind.ADVANCE_REQUEST], 'scheduled document type');
    if ((method === 'ADVANCE') !== (kind === 'ADVANCE_REQUEST')) bad('scheduled advance document and method');
    const { start, end, interval } = boundary(body.start, body.end, body.interval);
    const frequency = body.frequency ? choice(body.frequency, recurrenceUnits, 'recurrence frequency') : 'DAY';
    const dates = occurrenceDates(start, end, frequency, interval);
    if (dates.length > 1 && !['RECURRING', 'INSTALLMENT'].includes(method)) bad('single billing occurrence');
    const entries = body.allocations;
    if (!Array.isArray(entries) || !entries.length || entries.length > 100) bad('scheduled line allocations');
    return this.txs.write(async tx => {
      await billingLock(tx);
      const agreement = await this.access.agreement(tx, actor, id, p.schedule);
      await this.access.destination(tx, actor, agreement.clientId, p.create);
      const allocations = entries.map(entry => {
        const row = object(entry, ['lineId', 'total', 'percentage']);
        const lineId = idText(row.lineId), line = agreement.lines.find(value => value.id === lineId);
        if (!line || (row.total === undefined) === (row.percentage === undefined)) bad('one fixed amount or percentage for a schedule line');
        const amount = row.percentage === undefined ? money(row.total) :
          rounded(D(line.total).mul(decimal(row.percentage, 'scheduled percent', 4, '100')).div(100));
        if (amount.lte(0)) bad('positive scheduled amount');
        return { lineId, total: fixed(amount) };
      });
      if (new Set(allocations.map(line => line.lineId)).size !== allocations.length) bad('duplicate scheduled allocations');
      const plans = await tx.billingSchedule.findMany({ where: { agreementId: id, status: { in: ['ACTIVE', 'PAUSED'] } },
        include: { occurrences: { where: { invoiceId: null }, select: { dueOn: true } } } });
      const alreadyPlanned = (lineId: string) => plans.filter(plan => statutory(plan.kind) === statutory(kind))
        .reduce((sum, plan) => {
          const slot = this.configuration(plan).allocations.find(x => x.lineId === lineId);
          return sum.plus(D(slot?.total ?? '0').mul(plan.occurrences.length));
        }, D());
      for (const allocation of allocations) {
        const line = agreement.lines.find(value => value.id === allocation.lineId)!;
        if (plans.some(plan => statutory(plan.kind) === statutory(kind) &&
          this.configuration(plan).allocations.some(x => x.lineId === line.id) &&
          (plan.occurrences.some(day => dates.some(date => isoDay(date) === isoDay(day.dueOn))) ||
            (method === 'RECURRING' && plan.method === 'RECURRING' &&
              this.configuration(plan).dates.some(day => day >= isoDay(start) && day <= isoDay(end))))))
          throw new ConflictException('A schedule already claims this line and due date.');
        if (statutory(kind) && money(allocation.total).mul(dates.length).plus(alreadyPlanned(line.id)).gt(available(line)))
          throw new ConflictException('Scheduled obligations exceed the remaining commercial value.');
      }
      if (kind === 'ADVANCE_REQUEST') {
        const amount = allocations.reduce((sum, line) => sum.plus(line.total), D());
        const pending = plans.reduce((sum, plan) => plan.kind !== kind ? sum : sum.plus(
          this.configuration(plan).allocations.reduce((n, line) => n.plus(line.total), D()).mul(plan.occurrences.length)), D());
        const billed = await tx.billingClaim.aggregate({ where: { line: { agreementId: id },
          invoice: { kind, status: { in: [...activeBilling] } } }, _sum: { total: true } });
        if (amount.plus(pending).plus(billed._sum.total ?? 0).gt(money(record(agreement.snapshot).advance)))
          throw new ConflictException('The agreement-level advance obligation is already planned.');
      }
      const sample = readDraft({ key: 'validation', kind, method, currency: 'INR', clientId: agreement.clientId,
        addressId: body.addressId, place: body.place, milestoneId: body.milestoneId, allocations });
      if (sample.milestoneId) await this.milestones.verify(tx, actor, sample.milestoneId, allocations.map(line => line.lineId), kind, false);
      const configuration: Configuration = { addressId: sample.addressId, place: string(sample.place),
        dueDays: body.dueDays === undefined ? 0 : integer(body.dueDays, 'days until payable', 0, 365),
        allocations, dates: dates.map(isoDay), milestoneId: sample.milestoneId };
      const row = await tx.billingSchedule.create({ data: { agreementId: id, creatorId: actor.sub, method, kind,
        nextOn: dates[0], configuration: json(configuration), occurrences: { create: dates.map(dueOn => ({ dueOn })) } } });
      await billingAudit(tx, actor, 'BillingSchedule', row.id, 'CREATE', { occurrences: dates.length });
      return row;
    });
  }

  list(actor: Actor, query: unknown) {
    const input = object(query, ['page', 'limit']);
    const { page, size, skip } = pageNumbers(input.page, input.limit);
    return this.txs.db.$transaction(async tx => {
      const where = { agreement: await this.access.agreementFilter(tx, actor, p.schedule) };
      const [items, total] = await Promise.all([tx.billingSchedule.findMany({ where, skip, take: size,
        orderBy: [{ nextOn: 'asc' }, { id: 'asc' }],
        include: { agreement: { select: { client: { select: { displayName: true } } } },
          occurrences: { orderBy: { dueOn: 'desc' }, take: 20 } } }), tx.billingSchedule.count({ where })]);
      return { items, total, page, limit: size };
    });
  }

  update(actor: Actor, id: string, raw: unknown) {
    const body = object(raw, ['version', 'status']);
    const status = choice(body.status, ['ACTIVE', 'PAUSED', 'CANCELLED'], 'schedule status');
    return this.txs.write(async tx => {
      await billingLock(tx);
      const row = await this.scoped(tx, actor, idText(id));
      checkVersion(body.version, row.version);
      if (row.status === 'CANCELLED' || row.status === 'COMPLETED') throw new ConflictException('Schedule is closed.');
      const saved = await tx.billingSchedule.update({ where: { id }, data: { status,
        ...(status === 'CANCELLED' ? { nextOn: null } : {}), version: { increment: 1 } } });
      await billingAudit(tx, actor, 'BillingSchedule', id, 'STATUS', { status });
      return saved;
    });
  }

  async generate(actor: Actor, id: string) {
    idText(id);
    await this.txs.db.$transaction(tx => this.scoped(tx, actor, id));
    try {
      return await this.txs.write(async tx => {
        await billingLock(tx);
        const schedule = await this.scoped(tx, actor, id);
        if (schedule.status !== 'ACTIVE' || !schedule.nextOn || isoDay(schedule.nextOn) > previewDay(undefined)) return null;
        const occurrence = await tx.billingOccurrence.findUniqueOrThrow({ where: {
          scheduleId_dueOn: { scheduleId: id, dueOn: schedule.nextOn } } });
        if (occurrence.invoiceId) return this.access.invoice(tx, actor, occurrence.invoiceId);
        return this.generateDue(tx, actor, schedule, occurrence);
      });
    } catch (error) {
      await this.txs.write(async tx => {
        await billingLock(tx);
        const schedule = await this.scoped(tx, actor, id);
        if (schedule.status !== 'ACTIVE' || !schedule.nextOn) return;
        await tx.billingOccurrence.updateMany({ where: { scheduleId: id, dueOn: schedule.nextOn, invoiceId: null },
          data: { attempts: { increment: 1 }, lastAttemptAt: new Date(), lastFailure: 'DRAFT_GENERATION_FAILED' } });
        await billingAudit(tx, actor, 'BillingSchedule', id, 'GENERATION_FAILED');
      });
      throw error;
    }
  }

  private async generateDue(tx: Tx, actor: Actor, schedule: BillingSchedule,
    occurrence: { id: string; dueOn: Date }) {
    const configuration = this.configuration(schedule);
    const agreement = await this.access.agreement(tx, actor, schedule.agreementId, p.schedule);
    const draft = readDraft({ key: 'schedule-' + occurrence.id, kind: schedule.kind, method: schedule.method,
      clientId: agreement.clientId, currency: 'INR', addressId: configuration.addressId, place: configuration.place,
      allocations: configuration.allocations, milestoneId: configuration.milestoneId, dueOn: daysAfter(occurrence.dueOn, configuration.dueDays) });
    const row = await this.drafts.save(tx, actor, draft, { occurrenceId: occurrence.id });
    await tx.billingOccurrence.update({ where: { id: occurrence.id }, data: { invoiceId: row.id,
      attempts: { increment: 1 }, lastAttemptAt: new Date(), lastFailure: null } });
    const next = configuration.dates.find(date => date > isoDay(occurrence.dueOn));
    await tx.billingSchedule.update({ where: { id: schedule.id }, data: { nextOn: next ? dateOnly(next, 'scheduled date') : null,
      status: next ? 'ACTIVE' : 'COMPLETED', version: { increment: 1 } } });
    await billingAudit(tx, actor, 'BillingSchedule', schedule.id, 'DRAFT_GENERATED', { invoiceId: row.id, date: isoDay(occurrence.dueOn) });
    return row;
  }

  private configuration(row: BillingSchedule) { return row.configuration as unknown as Configuration; }

  private async scoped(tx: Tx, actor: Actor, id: string) {
    const row = await tx.billingSchedule.findFirst({ where: { id,
      agreement: await this.access.agreementFilter(tx, actor, p.schedule) } });
    if (!row) throw new NotFoundException('Billing schedule is unavailable.');
    return row;
  }

  private async tick() {
    try {
      const rows = await this.txs.db.billingSchedule.findMany({ where: { status: 'ACTIVE',
        nextOn: { lte: dateOnly(previewDay(undefined), 'business day') },
        creator: { status: 'ACTIVE', deletedAt: null, authenticationRetiredAt: null } },
        orderBy: [{ nextOn: 'asc' }, { id: 'asc' }], take: 25,
        include: { creator: { select: { userType: { select: { code: true } } } } } });
      for (const row of rows) {
        if (this.stopping) break;
        try { await this.generate({ sub: row.creatorId, userType: row.creator.userType?.code ?? '' }, row.id); }
        catch { this.logger.warn('An occurrence could not generate a draft.'); }
      }
    } catch { this.logger.warn('Billing scheduler is unavailable.'); }

  }
}
