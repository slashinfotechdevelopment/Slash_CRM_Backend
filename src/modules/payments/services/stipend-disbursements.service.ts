import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { StipendDisbursementStatus } from '../../../generated/prisma/enums';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { checkVersion, choice, idText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { assertFinancialPeriodOpen, istDateStr, istDateValue } from '../guards/financial-periods.guard';
import { PaymentAccessService, paymentLock } from './payment-access.service';
import { pp, paymentAudit } from '../repositories/payment-audit.repository';
import { D, digest, fixed, methodKindFromSettings, money, operationDigest, requireNonCashReference } from '../utils/payment-values.util';

@Injectable()
export class StipendDisbursementsService {
  constructor(
    private readonly txs: QuotationTransactionsService,
    private readonly access: PaymentAccessService,
  ) {}

  list(actor: Actor, enrollmentId?: string) {
    return this.txs.db.$transaction(async tx => {
      const batchScope = await this.access.stipendBatchFilter(tx, actor, pp.disburseStipend);
      const items = await tx.stipendDisbursement.findMany({
        where: {
          ...(enrollmentId ? { enrollmentId: idText(enrollmentId) } : {}),
          stipend: { enrollment: { placements: { some: { activeSlot: 1, batch: batchScope } } } },
        },
        include: {
          stipend: {
            include: {
              adjustments: true,
              enrollment: {
                select: {
                  id: true,
                  financialType: true,
                  participant: { select: { id: true, name: true, email: true } },
                },
              },
            },
          },
          bankAccount: { select: { id: true, bank: true, branch: true, accountLastFour: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 200,
      });
      return items;
    });
  }

  eligibleStipends(actor: Actor) {
    return this.txs.db.$transaction(async tx => {
      const batchScope = await this.access.stipendBatchFilter(tx, actor, pp.disburseStipend);
      const stipends = await tx.trainingStipend.findMany({
        where: { status: 'APPROVED', enrollment: { financialType: 'STIPEND_BASED', placements: { some: { activeSlot: 1, batch: batchScope } } } },
        include: {
          adjustments: true,
          enrollment: { select: { id: true, financialType: true, participant: { select: { id: true, name: true, email: true } } } },
          disbursements: { where: { status: { in: ['PENDING_APPROVAL', 'APPROVED', 'DISBURSED'] } }, select: { amount: true, status: true } },
        },
        orderBy: { periodStart: 'desc' },
        take: 200,
      });
      return stipends.map(s => {
        const payable = s.adjustments.reduce((acc, a) => acc.plus(a.amount), D(s.amount));
        const disbursed = s.disbursements.filter(d => d.status === 'DISBURSED').reduce((acc, d) => acc.plus(d.amount), D());
        const reserved = s.disbursements.filter(d => d.status !== 'DISBURSED').reduce((acc, d) => acc.plus(d.amount), D());
        const remaining = payable.minus(disbursed).minus(reserved);
        const derivedStatus = disbursed.eq(0)
          ? (reserved.gt(0) ? 'PENDING_DISBURSEMENT' : 'ELIGIBLE')
          : disbursed.gte(payable) ? 'DISBURSED' : 'PARTIALLY_DISBURSED';
        return {
          id: s.id,
          enrollmentId: s.enrollmentId,
          participant: s.enrollment.participant,
          periodStart: s.periodStart,
          periodEnd: s.periodEnd,
          currency: s.currency,
          payable: fixed(payable),
          disbursed: fixed(disbursed),
          reserved: fixed(reserved),
          remaining: fixed(remaining.gt(0) ? remaining : D()),
          derivedStatus,
        };
      });
    });
  }

  create(actor: Actor, input: unknown) {
    const body = object(input, ['idempotencyKey', 'stipendId', 'amount', 'paymentMethodId', 'bankAccountId', 'effectiveDate', 'transactionRef', 'reason']);
    const operationKey = operationDigest(body.idempotencyKey, 'stipend disbursement key');
    const stipendId = idText(body.stipendId);
    const amount = money(body.amount, 'stipend disbursement amount');
    const effStr = body.effectiveDate ? istDateStr(String(body.effectiveDate)) : istDateStr();
    const effectiveDate = istDateValue(effStr);
    const reason = requiredText(body.reason, 'disbursement note', 500);

    const reqHash = digest({ actor: actor.sub, stipendId, amount: fixed(amount), paymentMethodId: body.paymentMethodId, bankAccountId: body.bankAccountId ?? null, effectiveDate: effStr, reason });

    return this.txs.write(async tx => {
      await paymentLock(tx);
      const batchScope = await this.access.stipendBatchFilter(tx, actor, pp.disburseStipend);
      const existing = await tx.stipendDisbursement.findUnique({ where: { operationKey } });
      if (existing) {
        if (existing.requestHash !== reqHash) throw new ConflictException('Stipend idempotency key was already used with different details.');
        return existing;
      }

      await assertFinancialPeriodOpen(tx, effectiveDate);
      const stipend = await tx.trainingStipend.findFirst({
        where: { id: stipendId, enrollment: { placements: { some: { activeSlot: 1, batch: batchScope } } } },
        include: { adjustments: true, enrollment: { select: { id: true, financialType: true } } },
      });
      if (!stipend) throw new NotFoundException('Training stipend obligation not found.');
      if (stipend.status !== 'APPROVED') throw new ConflictException('Only APPROVED training stipends are eligible for disbursement.');
      if (stipend.enrollment.financialType !== 'STIPEND_BASED') {
        throw new ConflictException('Stipend disbursements apply strictly to STIPEND_BASED internship obligations.');
      }

      const method = await tx.paymentMethod.findUnique({ where: { id: idText(body.paymentMethodId) } });
      if (!method || method.status !== 'ACTIVE') throw new ConflictException('Active payment method required.');
      const methodKind = methodKindFromSettings(method.code, method.name);
      const bankAccountId = body.bankAccountId ? idText(body.bankAccountId) : null;
      if (bankAccountId) {
        const bank = await tx.organizationBankAccount.findUnique({ where: { id: bankAccountId } });
        if (!bank || bank.status !== 'ACTIVE') throw new ConflictException('Active bank account required.');
      }

      const payable = stipend.adjustments.reduce((acc, a) => acc.plus(a.amount), D(stipend.amount));
      const committed = await this.committedTotal(tx, stipend.id);
      if (amount.gt(payable.minus(committed))) {
        throw new ConflictException(`Disbursement INR ${fixed(amount)} exceeds remaining payable stipend balance INR ${fixed(payable.minus(committed))}.`);
      }

      const snapHash = digest({ stipendId, enrollmentId: stipend.enrollmentId, amount: fixed(amount), effectiveDate: effStr, reason });
      const row = await tx.stipendDisbursement.create({
        data: {
          operationKey,
          requestHash: reqHash,
          stipendId: stipend.id,
          enrollmentId: stipend.enrollmentId,
          currency: 'INR',
          amount: fixed(amount),
          methodKind,
          bankAccountId,
          transactionRef: body.transactionRef ? String(body.transactionRef).trim().slice(0, 120) : null,
          effectiveDate,
          creatorId: actor.sub,
          reason,
          snapshotHash: snapHash,
          status: StipendDisbursementStatus.PENDING_APPROVAL,
        },
      });
      await paymentAudit(tx, actor, 'StipendDisbursement', row.id, 'CREATE_STIPEND_DISBURSEMENT', { stipendId, amount: fixed(amount) });
      return row;
    });
  }

  transition(actor: Actor, rawId: string, action: string, input: unknown) {
    const id = idText(rawId);
    const act = choice(action, ['approve', 'reject', 'confirm', 'reverse'] as const, 'stipend action');
    const body = object(input ?? {}, ['version', 'transactionRef', 'effectiveDate', 'reason']);

    return this.txs.write(async tx => {
      await paymentLock(tx);
      const perm = act === 'approve' || act === 'reject' ? pp.approve : pp.disburseStipend;
      const batchScope = await this.access.stipendBatchFilter(tx, actor, perm);
      const row = await tx.stipendDisbursement.findFirst({
        where: { id, stipend: { enrollment: { placements: { some: { activeSlot: 1, batch: batchScope } } } } },
      });
      if (!row) throw new NotFoundException('Stipend disbursement not found.');
      checkVersion(body.version, row.version);

      const now = new Date();
      if (act === 'approve') {
        if (row.status !== StipendDisbursementStatus.PENDING_APPROVAL) throw new ConflictException('Stipend disbursement is not pending approval.');
        if (row.creatorId === actor.sub) throw new ConflictException('Creator cannot approve their own stipend disbursement.');
        const updated = await tx.stipendDisbursement.update({
          where: { id },
          data: { status: StipendDisbursementStatus.APPROVED, approvedById: actor.sub, approvedAt: now, version: { increment: 1 } },
        });
        await paymentAudit(tx, actor, 'StipendDisbursement', id, 'APPROVE_STIPEND', { amount: row.amount });
        return updated;
      }
      if (act === 'reject') {
        if (row.status !== StipendDisbursementStatus.PENDING_APPROVAL) throw new ConflictException('Only pending stipend disbursements can be rejected.');
        const reason = requiredText(body.reason, 'rejection reason', 400);
        return tx.stipendDisbursement.update({
          where: { id },
          data: { status: StipendDisbursementStatus.REJECTED, reason: `${row.reason} [Rejected: ${reason}]`.slice(0, 500), version: { increment: 1 } },
        });
      }
      if (act === 'confirm') {
        if (row.status !== StipendDisbursementStatus.APPROVED) throw new ConflictException('Only approved stipend disbursements can be confirmed.');
        const postDay = body.effectiveDate ? istDateValue(String(body.effectiveDate)) : (row.effectiveDate ?? istDateValue());
        await assertFinancialPeriodOpen(tx, postDay);
        if (row.methodKind !== 'CASH') requireNonCashReference(row.methodKind, body.transactionRef ?? row.transactionRef, 'stipend payout reference');
        const updated = await tx.stipendDisbursement.update({
          where: { id },
          data: {
            status: StipendDisbursementStatus.DISBURSED,
            effectiveDate: postDay,
            transactionRef: body.transactionRef ? String(body.transactionRef).trim().slice(0, 120) : row.transactionRef,
            confirmedById: actor.sub,
            confirmedAt: now,
            version: { increment: 1 },
          },
        });
        await paymentAudit(tx, actor, 'StipendDisbursement', id, 'DISBURSE_STIPEND', { stipendId: row.stipendId, amount: row.amount });
        return updated;
      }
      // Reverse
      if (row.status !== StipendDisbursementStatus.DISBURSED) throw new ConflictException('Only disbursed stipends can be reversed.');
      const reason = requiredText(body.reason, 'reversal reason', 400);
      const revDay = body.effectiveDate ? istDateValue(String(body.effectiveDate)) : (row.effectiveDate ?? istDateValue());
      await assertFinancialPeriodOpen(tx, revDay);
      const updated = await tx.stipendDisbursement.update({
        where: { id },
        data: {
          status: StipendDisbursementStatus.REVERSED,
          reversedById: actor.sub,
          reversedAt: now,
          reason: `${row.reason} [Reversed: ${reason}]`.slice(0, 500),
          version: { increment: 1 },
        },
      });
      await paymentAudit(tx, actor, 'StipendDisbursement', id, 'REVERSE_STIPEND', { stipendId: row.stipendId, reason });
      return updated;
    });
  }

  private async committedTotal(tx: Tx, stipendId: string) {
    const active = await tx.stipendDisbursement.findMany({
      where: { stipendId, status: { in: [StipendDisbursementStatus.PENDING_APPROVAL, StipendDisbursementStatus.APPROVED, StipendDisbursementStatus.DISBURSED] } },
      select: { amount: true },
    });
    return active.reduce((s, d) => s.plus(d.amount), D());
  }
}
