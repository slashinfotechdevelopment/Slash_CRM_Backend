import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { BankLineStatus, ReconciliationTarget } from '../../../generated/prisma/enums';
import type { Upload } from '../../commercial-documents/services/commercial-media.service';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { choice, idText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { resolveExpectedGross } from '../utils/bank-reconciliation.util';
import { parseBankStatementBuffer } from '../utils/bank-statement-parser.util';
import { PaymentAccessService, paymentLock } from './payment-access.service';
import { assertFundsAvailable, withoutChequeHold } from '../repositories/payment-cheque-hold.repository';
import { paymentAudit, pp } from '../repositories/payment-audit.repository';
import { D, digest, fixed, json, money, operationDigest } from '../utils/payment-values.util';

@Injectable()
export class BankReconciliationService {
  constructor(
    private readonly txs: QuotationTransactionsService,
    private readonly access: PaymentAccessService,
  ) {}

  previewUpload(actor: Actor, bankAccountId: string, file: Upload | undefined) {
    return this.txs.db.$transaction(async tx => {
      await this.access.requireGlobal(tx, actor, pp.reconcile);
      if (!file) throw new ConflictException('Upload a CSV or XLSX bank statement file.');
      const parsed = parseBankStatementBuffer(idText(bankAccountId), file.originalname, file.buffer);
      return { format: parsed.format, fileSha256: parsed.fileSha256, mapping: parsed.mapping, rowCount: parsed.rows.length, previewRows: parsed.rows.slice(0, 50) };
    });
  }

  importStatement(actor: Actor, input: unknown, file: Upload | undefined) {
    const body = object(input, ['bankAccountId']);
    const bankAccountId = idText(body.bankAccountId);
    if (!file) throw new ConflictException('Upload a CSV or XLSX bank statement file.');
    const parsed = parseBankStatementBuffer(bankAccountId, file.originalname, file.buffer);

    return this.txs.write(async tx => {
      await paymentLock(tx);
      await this.access.requireGlobal(tx, actor, pp.reconcile);
      const bank = await tx.organizationBankAccount.findUnique({ where: { id: bankAccountId } });
      if (!bank) throw new NotFoundException('Organization bank account not found.');

      const dupFile = await tx.bankStatementImport.findUnique({ where: { bankAccountId_fileSha256: { bankAccountId, fileSha256: parsed.fileSha256 } } });
      if (dupFile) throw new ConflictException('This bank statement file has already been imported for this bank account.');

      const fps = parsed.rows.map(r => r.fingerprint);
      const dupLine = await tx.bankStatementLine.findFirst({ where: { fingerprint: { in: fps } }, select: { rowIndex: true, txDate: true, amount: true } });
      if (dupLine) throw new ConflictException(`Duplicate statement line detected (amount INR ${dupLine.amount}) — statement lines are already imported.`);

      const imp = await tx.bankStatementImport.create({
        data: {
          bankAccountId, filename: file.originalname.slice(0, 200), fileSha256: parsed.fileSha256,
          format: parsed.format, rowCount: parsed.rows.length, mapping: json(parsed.mapping), importedById: actor.sub,
        },
      });
      await tx.bankStatementLine.createMany({
        data: parsed.rows.map(r => ({
          importId: imp.id, bankAccountId, rowIndex: r.rowIndex, txDate: r.txDate, direction: r.direction,
          amount: r.amount, reference: r.reference, description: r.description, status: BankLineStatus.UNMATCHED, fingerprint: r.fingerprint,
        })),
      });
      await paymentAudit(tx, actor, 'BankStatementImport', imp.id, 'IMPORT_STATEMENT', { bankAccountId, rowCount: parsed.rows.length });
      return tx.bankStatementImport.findUniqueOrThrow({ where: { id: imp.id }, include: { lines: { orderBy: { rowIndex: 'asc' } } } });
    });
  }

  listImports(actor: Actor) {
    return this.txs.db.$transaction(async tx => {
      await this.access.requireGlobal(tx, actor, pp.reconcile);
      return tx.bankStatementImport.findMany({
        orderBy: { createdAt: 'desc' },
        include: { bankAccount: { select: { id: true, bank: true, branch: true, accountLastFour: true } }, _count: { select: { lines: true } } },
        take: 50,
      });
    });
  }

  listLines(actor: Actor, importId?: string) {
    return this.txs.db.$transaction(async tx => {
      await this.access.requireGlobal(tx, actor, pp.reconcile);
      return tx.bankStatementLine.findMany({
        where: importId ? { importId: idText(importId) } : undefined,
        orderBy: [{ txDate: 'desc' }, { rowIndex: 'asc' }],
        include: { bankAccount: { select: { id: true, bank: true, accountLastFour: true } }, matches: { where: { status: 'CONFIRMED' } } },
        take: 500,
      });
    });
  }

  async suggestMatches(actor: Actor, rawImportId?: string) {
    const importId = rawImportId ? idText(rawImportId) : undefined;
    return this.txs.db.$transaction(async tx => {
      await this.access.requireGlobal(tx, actor, pp.reconcile);
      const payScope = await this.access.paymentFilter(tx, actor, pp.reconcile);
      const stipendScope = await this.access.stipendReconciliationScope(tx, actor);
      const lines = await tx.bankStatementLine.findMany({ where: { ...(importId ? { importId } : {}), status: { not: BankLineStatus.RECONCILED } }, orderBy: { rowIndex: 'asc' } });
      const bankAccountId = lines[0]?.bankAccountId;
      const [payments, refunds, stipends] = await Promise.all([
        tx.paymentRecord.findMany({ where: { status: 'CONFIRMED', isSimulated: false, ...withoutChequeHold, ...(bankAccountId ? { OR: [{ bankAccountId }, { bankAccountId: null }] } : {}), ...payScope }, include: { client: { select: { displayName: true } } }, take: 200 }),
        tx.paymentRefund.findMany({ where: { status: 'DISBURSED', payment: payScope }, include: { client: { select: { displayName: true } } }, take: 200 }),
        tx.stipendDisbursement.findMany({ where: { status: 'DISBURSED', ...stipendScope }, take: 200 }),
      ]);
      return lines.map(line => {
        const remaining = D(line.amount).minus(line.matchedAmount);
        const candidates: { targetKind: string; targetId: string; amount: string; label: string; score: number }[] = [];
        if (line.direction === 'CREDIT') {
          for (const p of payments) {
            if (p.bankAccountId && p.bankAccountId !== line.bankAccountId) continue;
            let score = 0;
            if (D(p.amount).eq(remaining)) score += 60;
            if (p.referenceNormalized && line.reference && line.reference.toUpperCase().includes(p.referenceNormalized)) score += 40;
            if (score >= 50) candidates.push({ targetKind: ReconciliationTarget.CUSTOMER_PAYMENT, targetId: p.id, amount: fixed(p.amount), label: `${p.client.displayName} (${p.methodKind})`, score });
          }
        } else {
          for (const r of refunds) {
            if (r.bankAccountId && r.bankAccountId !== line.bankAccountId) continue;
            let score = D(r.amount).eq(remaining) ? 60 : 0;
            if (r.transactionRef && line.reference && line.reference.toUpperCase().includes(r.transactionRef.toUpperCase())) score += 40;
            if (score >= 50) candidates.push({ targetKind: ReconciliationTarget.PAYMENT_REFUND, targetId: r.id, amount: fixed(r.amount), label: `Refund ${r.client.displayName}`, score });
          }
          for (const s of stipends) {
            if (s.bankAccountId && s.bankAccountId !== line.bankAccountId) continue;
            let score = D(s.amount).eq(remaining) ? 60 : 0;
            if (s.transactionRef && line.reference && line.reference.toUpperCase().includes(s.transactionRef.toUpperCase())) score += 40;
            if (score >= 50) candidates.push({ targetKind: ReconciliationTarget.STIPEND_DISBURSEMENT, targetId: s.id, amount: fixed(s.amount), label: `Stipend Payout ${s.id.slice(-6)}`, score });
          }
        }
        return { lineId: line.id, txDate: line.txDate, direction: line.direction, amount: fixed(line.amount), remaining: fixed(remaining), suggestions: candidates.sort((a, b) => b.score - a.score).slice(0, 5) };
      });
    });
  }

  confirmMatches(actor: Actor, input: unknown) {
    const body = object(input, ['idempotencyKey', 'matches']);
    const listRaw = Array.isArray(body.matches) ? body.matches : [];
    if (!listRaw.length || listRaw.length > 50) throw new ConflictException('Provide 1 to 50 reconciliation matches.');
    const parsed = listRaw.map(raw => {
      const m = object(raw, ['statementLineId', 'targetKind', 'targetId', 'matchedAmount', 'feeAmount', 'grossAmount']);
      const fee = m.feeAmount === undefined || m.feeAmount === null || m.feeAmount === ''
        ? D() : money(m.feeAmount, 'reconciliation fee amount');
      return {
        lineId: idText(m.statementLineId), targetKind: choice(m.targetKind, Object.values(ReconciliationTarget), 'reconciliation target'),
        targetId: idText(m.targetId), matched: money(m.matchedAmount, 'matched amount'), fee, rawGross: m.grossAmount,
      };
    });
    const hasKey = body.idempotencyKey !== undefined && body.idempotencyKey !== null && String(body.idempotencyKey).trim() !== '';
    const opKey = hasKey ? operationDigest(body.idempotencyKey, 'reconciliation idempotency key') : '';
    const reqHash = hasKey ? digest({ op: 'RECON_MATCH', actor: actor.sub, parsed: parsed.map(x => ({ ...x, matched: fixed(x.matched), fee: fixed(x.fee) })) }) : '';

    return this.txs.write(async tx => {
      await paymentLock(tx);
      await this.access.requireGlobal(tx, actor, pp.reconcile);
      if (hasKey) {
        const log = await tx.auditLog.findFirst({ where: { module: 'payments', entityType: 'ReconIdempotency', requestId: opKey } });
        if (log) {
          const saved = record(log.newValues);
          if (string(saved.requestHash) !== reqHash) throw new ConflictException('Reconciliation idempotency key was already used with different details.');
          const ids = Array.isArray(saved.matchIds) ? saved.matchIds.map(String) : [];
          return tx.bankReconciliationMatch.findMany({ where: { id: { in: ids } }, orderBy: { createdAt: 'asc' } });
        }
      }

      const lineRemMap = new Map<string, ReturnType<typeof D>>();
      const lineMatchedTotals = new Map<string, { total: ReturnType<typeof D>; bankAmount: ReturnType<typeof D> }>();
      const targetRemMap = new Map<string, ReturnType<typeof D>>();
      const created = [];

      for (const m of parsed) {
        const line = await tx.bankStatementLine.findUniqueOrThrow({ where: { id: m.lineId } });
        if (!lineRemMap.has(line.id)) {
          lineRemMap.set(line.id, D(line.amount).minus(line.matchedAmount));
          lineMatchedTotals.set(line.id, { total: D(line.matchedAmount), bankAmount: D(line.amount) });
        }
        const remLine = lineRemMap.get(line.id)!;
        if (m.matched.gt(remLine)) {
          throw new ConflictException(`Matched amount INR ${fixed(m.matched)} exceeds remaining bank line balance INR ${fixed(remLine)}.`);
        }

        const grossStr = resolveExpectedGross(line.direction, m.targetKind, m.matched, m.fee, m.rawGross);
        const grossDec = D(grossStr);
        const tKey = `${m.targetKind}:${m.targetId}`;
        if (!targetRemMap.has(tKey)) {
          targetRemMap.set(tKey, await this.targetRemainingGross(tx, actor, m.targetKind, m.targetId, line.bankAccountId));
        }
        const remTarget = targetRemMap.get(tKey)!;
        if (grossDec.gt(remTarget)) {
          throw new ConflictException(`Matched gross amount INR ${grossStr} exceeds remaining transaction balance INR ${fixed(remTarget)}.`);
        }

        const matchRow = await tx.bankReconciliationMatch.create({
          data: {
            statementLineId: m.lineId, targetKind: m.targetKind,
            paymentId: m.targetKind === 'CUSTOMER_PAYMENT' ? m.targetId : null,
            refundId: m.targetKind === 'PAYMENT_REFUND' ? m.targetId : null,
            stipendDisbursementId: m.targetKind === 'STIPEND_DISBURSEMENT' ? m.targetId : null,
            matchedAmount: fixed(m.matched), grossAmount: grossStr, feeAmount: fixed(m.fee),
            actorId: actor.sub, status: 'CONFIRMED',
          },
        });
        lineRemMap.set(line.id, remLine.minus(m.matched));
        targetRemMap.set(tKey, remTarget.minus(grossDec));
        const lm = lineMatchedTotals.get(line.id)!;
        lm.total = lm.total.plus(m.matched);
        await tx.bankStatementLine.update({
          where: { id: line.id },
          data: { matchedAmount: fixed(lm.total), status: lm.total.eq(lm.bankAmount) ? BankLineStatus.RECONCILED : BankLineStatus.PARTIAL },
        });
        created.push(matchRow);
      }

      if (hasKey) {
        await tx.auditLog.create({ data: { module: 'payments', actorUserId: actor.sub, entityType: 'ReconIdempotency', entityId: created[0].id.slice(0, 30), requestId: opKey, action: 'CREATE', newValues: { requestHash: reqHash, matchIds: created.map(c => c.id) } as Prisma.InputJsonObject } });
      }
      await paymentAudit(tx, actor, 'BankReconciliationMatch', created[0].id, 'CONFIRM_RECON_MATCHES', { count: created.length });
      return created;
    });
  }

  unmatch(actor: Actor, rawMatchId: string, input: unknown) {
    const matchId = idText(rawMatchId);
    const body = object(input, ['reason', 'idempotencyKey']);
    const reason = requiredText(body.reason, 'unmatch reason', 500);
    const hasKey = body.idempotencyKey !== undefined && body.idempotencyKey !== null && String(body.idempotencyKey).trim() !== '';
    const opKey = hasKey ? operationDigest(body.idempotencyKey, 'reconciliation idempotency key') : '';
    const reqHash = hasKey ? digest({ op: 'RECON_UNMATCH', actor: actor.sub, matchId, reason }) : '';

    return this.txs.write(async tx => {
      await paymentLock(tx);
      await this.access.requireGlobal(tx, actor, pp.reconcile);
      if (hasKey) {
        const log = await tx.auditLog.findFirst({ where: { module: 'payments', entityType: 'ReconIdempotency', requestId: opKey } });
        if (log) {
          const saved = record(log.newValues);
          if (string(saved.requestHash) !== reqHash) throw new ConflictException('Unmatch idempotency key was already used with different details.');
          return tx.bankReconciliationMatch.findUniqueOrThrow({ where: { id: matchId } });
        }
      }
      const match = await tx.bankReconciliationMatch.findUnique({ where: { id: matchId } });
      if (!match || match.status !== 'CONFIRMED') throw new NotFoundException('Active reconciliation match not found.');
      if (match.paymentId) await this.access.payment(tx, actor, match.paymentId, pp.reconcile);
      else if (match.refundId) {
        const filter = await this.access.paymentFilter(tx, actor, pp.reconcile);
        if (!await tx.paymentRefund.count({ where: { id: match.refundId, payment: filter } })) throw new NotFoundException('Target refund is outside your scope.');
      } else if (match.stipendDisbursementId) {
        const scope = await this.access.stipendReconciliationScope(tx, actor);
        if (!await tx.stipendDisbursement.count({ where: { id: match.stipendDisbursementId, ...scope } })) throw new NotFoundException('Target stipend disbursement is outside your scope.');
      }

      const updated = await tx.bankReconciliationMatch.update({ where: { id: matchId }, data: { status: 'UNMATCHED', unmatchReason: reason } });
      const activeSum = await tx.bankReconciliationMatch.findMany({ where: { statementLineId: match.statementLineId, status: 'CONFIRMED' }, select: { matchedAmount: true } });
      const matched = activeSum.reduce((s, r) => s.plus(r.matchedAmount), D());
      const line = await tx.bankStatementLine.findUniqueOrThrow({ where: { id: match.statementLineId } });
      const status = matched.eq(0) ? BankLineStatus.UNMATCHED : matched.eq(line.amount) ? BankLineStatus.RECONCILED : BankLineStatus.PARTIAL;
      await tx.bankStatementLine.update({ where: { id: line.id }, data: { matchedAmount: fixed(matched), status } });
      if (hasKey) {
        await tx.auditLog.create({ data: { module: 'payments', actorUserId: actor.sub, entityType: 'ReconIdempotency', entityId: matchId.slice(0, 30), requestId: opKey, action: 'UPDATE', newValues: { requestHash: reqHash } as Prisma.InputJsonObject } });
      }
      await paymentAudit(tx, actor, 'BankReconciliationMatch', matchId, 'UNMATCH_RECON', { reason });
      return updated;
    });
  }

  private async targetRemainingGross(tx: Tx, actor: Actor, targetKind: ReconciliationTarget, targetId: string, lineBankAccountId: string) {
    let targetTotal: ReturnType<typeof D>;
    let existingWhere: Prisma.BankReconciliationMatchWhereInput;
    if (targetKind === 'CUSTOMER_PAYMENT') {
      const p = await this.access.payment(tx, actor, targetId, pp.reconcile);
      assertFundsAvailable(p);
      if (p.status !== 'CONFIRMED' || p.isSimulated) throw new ConflictException('Only confirmed real payments can be reconciled.');
      if (p.currency !== 'INR') throw new ConflictException('Only INR payments can be reconciled.');
      if (p.bankAccountId && p.bankAccountId !== lineBankAccountId) throw new ConflictException('Payment belongs to a different organization bank account.');
      targetTotal = D(p.amount);
      existingWhere = { paymentId: targetId, status: 'CONFIRMED' };
    } else if (targetKind === 'PAYMENT_REFUND') {
      const filter = await this.access.paymentFilter(tx, actor, pp.reconcile);
      const r = await tx.paymentRefund.findFirst({ where: { id: targetId, payment: filter } });
      if (!r) throw new NotFoundException('Target refund is unavailable or outside your scope.');
      if (r.status !== 'DISBURSED') throw new ConflictException('Only disbursed refunds can be reconciled.');
      if (r.bankAccountId && r.bankAccountId !== lineBankAccountId) throw new ConflictException('Refund belongs to a different organization bank account.');
      targetTotal = D(r.amount);
      existingWhere = { refundId: targetId, status: 'CONFIRMED' };
    } else {
      const scope = await this.access.stipendReconciliationScope(tx, actor);
      const s = await tx.stipendDisbursement.findFirst({ where: { id: targetId, ...scope } });
      if (!s) throw new NotFoundException('Target stipend disbursement is unavailable or outside your scope.');
      if (s.status !== 'DISBURSED') throw new ConflictException('Only disbursed stipends can be reconciled.');
      if (s.bankAccountId && s.bankAccountId !== lineBankAccountId) throw new ConflictException('Stipend disbursement belongs to a different bank account.');
      targetTotal = D(s.amount);
      existingWhere = { stipendDisbursementId: targetId, status: 'CONFIRMED' };
    }
    const prior = await tx.bankReconciliationMatch.findMany({ where: existingWhere, select: { grossAmount: true, matchedAmount: true } });
    return targetTotal.minus(prior.reduce((sum, row) => sum.plus(row.grossAmount ?? row.matchedAmount), D()));
  }
}
