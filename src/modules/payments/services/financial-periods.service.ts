import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { dateOnly, idText, integer, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { pp, paymentAudit } from '../repositories/payment-audit.repository';
import { PaymentAccessService, paymentLock } from './payment-access.service';
import { chequeHoldWhere } from '../repositories/payment-cheque-hold.repository';

@Injectable()
export class FinancialPeriodsService {
  constructor(
    private readonly txs: QuotationTransactionsService,
    private readonly access: PaymentAccessService,
  ) {}

  async list(actor: Actor) {
    return this.txs.db.$transaction(async tx => {
      await this.access.requireGlobal(tx, actor, pp.view);
      return tx.financialPeriod.findMany({
        orderBy: [{ startsOn: 'desc' }],
        include: {
          closedBy: { select: { id: true, name: true } },
          reopenedBy: { select: { id: true, name: true } },
        },
      });
    });
  }

  async generateFiscalYear(actor: Actor, input: unknown) {
    const body = object(input, ['fiscalStartYear']);
    const startYear = integer(body.fiscalStartYear, 'fiscal start year', 2020, 2100);
    return this.txs.write(async tx => {
      await paymentLock(tx);
      await this.access.requireGlobal(tx, actor, pp.periods);
      const finance = await tx.organizationFinanceSettings.findUnique({ where: { profileId: 1 }, select: { fiscalMonth: true } });
      const startMonth = finance?.fiscalMonth ?? 4;
      const created = [];
      for (let i = 0; i < 12; i++) {
        const d = new Date(Date.UTC(startYear, startMonth - 1 + i, 1));
        const y = d.getUTCFullYear();
        const m = d.getUTCMonth() + 1;
        const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
        const startsOn = dateOnly(`${y}-${String(m).padStart(2, '0')}-01`, 'period start');
        const endsOn = dateOnly(`${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`, 'period end');
        const code = `${y}-${String(m).padStart(2, '0')}`;
        const exists = await tx.financialPeriod.findUnique({ where: { code } });
        if (!exists) {
          created.push(await tx.financialPeriod.create({
            data: { code, fiscalYear: startYear, periodMonth: m, startsOn, endsOn, status: 'OPEN' },
          }));
        }
      }
      await paymentAudit(tx, actor, 'FinancialPeriod', String(startYear), 'GENERATE_FY', { fiscalStartYear: startYear, createdCount: created.length });
      return created;
    });
  }

  async createCustom(actor: Actor, input: unknown) {
    const body = object(input, ['code', 'fiscalYear', 'periodMonth', 'startsOn', 'endsOn']);
    const code = requiredText(body.code, 'period code', 16, /^[A-Za-z0-9_-]{3,16}$/);
    const fiscalYear = integer(body.fiscalYear, 'fiscal year', 2020, 2100);
    const periodMonth = integer(body.periodMonth ?? 1, 'period month', 1, 12);
    const startsOn = dateOnly(body.startsOn, 'period start date');
    const endsOn = dateOnly(body.endsOn, 'period end date');
    if (endsOn < startsOn) throw new ConflictException('Period end date must be on or after start date.');
    return this.txs.write(async tx => {
      await paymentLock(tx);
      await this.access.requireGlobal(tx, actor, pp.periods);
      const overlap = await tx.financialPeriod.findFirst({ where: { startsOn: { lte: endsOn }, endsOn: { gte: startsOn } } });
      if (overlap) throw new ConflictException(`Date range overlaps existing financial period "${overlap.code}".`);
      const row = await tx.financialPeriod.create({ data: { code, fiscalYear, periodMonth, startsOn, endsOn, status: 'OPEN' } });
      await paymentAudit(tx, actor, 'FinancialPeriod', row.id, 'CREATE_PERIOD', { code });
      return row;
    });
  }

  async close(actor: Actor, rawId: string, input?: unknown) {
    const id = idText(rawId);
    const body = object(input ?? {}, ['reason']);
    const reason = body.reason ? requiredText(body.reason, 'close note', 500) : null;
    return this.txs.write(async tx => {
      await paymentLock(tx);
      await this.access.requireGlobal(tx, actor, pp.periods);
      const period = await this.periodOrThrow(tx, id);
      if (period.status === 'CLOSED') return period;

      const [pendingPayments, pendingRefunds, pendingReversals, pendingStipends] = await Promise.all([
        tx.paymentRecord.count({
          where: { effectiveDate: { gte: period.startsOn, lte: period.endsOn }, status: { in: ['DRAFT', 'PENDING_VERIFICATION', 'PENDING_APPROVAL', 'APPROVED', 'PENDING_CLEARANCE'] } },
        }),
        tx.paymentRefund.count({
          where: { effectiveDate: { gte: period.startsOn, lte: period.endsOn }, status: { in: ['DRAFT', 'PENDING_APPROVAL', 'APPROVED'] } },
        }),
        tx.paymentReversal.count({
          where: { effectiveDate: { gte: period.startsOn, lte: period.endsOn }, OR: [
            { status: { in: ['PENDING_APPROVAL', 'APPROVED'] } },
            { AND: [chequeHoldWhere, { status: 'REJECTED', payment: { status: 'CONFIRMED' } }] },
          ] },
        }),
        tx.stipendDisbursement.count({
          where: { effectiveDate: { gte: period.startsOn, lte: period.endsOn }, status: { in: ['PENDING_APPROVAL', 'APPROVED'] } },
        }),
      ]);
      const blockers = pendingPayments + pendingRefunds + pendingReversals + pendingStipends;
      if (blockers > 0) {
        throw new ConflictException(
          `Cannot close period "${period.code}": ${pendingPayments} pending payments, ${pendingRefunds} refunds, ${pendingReversals} reversals, ${pendingStipends} stipend disbursements remain unresolved.`,
        );
      }
      const updated = await tx.financialPeriod.update({
        where: { id },
        data: { status: 'CLOSED', closedAt: new Date(), closedById: actor.sub, reason: reason ?? period.reason, version: { increment: 1 } },
      });
      await paymentAudit(tx, actor, 'FinancialPeriod', id, 'CLOSE_PERIOD', { code: period.code });
      return updated;
    });
  }

  async reopen(actor: Actor, rawId: string, input: unknown) {
    const id = idText(rawId);
    const body = object(input, ['reason']);
    const reason = requiredText(body.reason, 'period reopen reason', 500);
    return this.txs.write(async tx => {
      await paymentLock(tx);
      await this.access.requireGlobal(tx, actor, pp.periods);
      const period = await this.periodOrThrow(tx, id);
      if (period.status === 'OPEN') throw new ConflictException('Financial period is already open.');
      const updated = await tx.financialPeriod.update({
        where: { id },
        data: { status: 'OPEN', reopenedAt: new Date(), reopenedById: actor.sub, reason, version: { increment: 1 } },
      });
      await paymentAudit(tx, actor, 'FinancialPeriod', id, 'REOPEN_PERIOD', { code: period.code, reason });
      return updated;
    });
  }

  private async periodOrThrow(tx: Tx, id: string) {
    const period = await tx.financialPeriod.findUnique({ where: { id } });
    if (!period) throw new NotFoundException('Financial period not found.');
    return period;
  }
}
