import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { PaymentKind, PaymentStatus } from '../../../generated/prisma/enums';
import { record } from '../../commercial-documents/utils/document-projection.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { checkVersion, choice, idText, nullableText, object } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { assertFinancialPeriodOpen, istDateStr, istDateValue } from '../guards/financial-periods.guard';
import { PaymentAccessService, paymentLock } from './payment-access.service';
import { PaymentGstService } from './payment-gst.service';
import { PaymentPartiesService } from './payment-parties.service';
import { paymentAudit, pp } from '../repositories/payment-audit.repository';
import { digest, fixed, inr, json, money, normalizeRef, operationDigest, referenceUniqueKey } from '../utils/payment-values.util';

const paymentKinds = [PaymentKind.INVOICE_PAYMENT, PaymentKind.ADVANCE_RECEIPT] as const;

@Injectable()
export class PaymentDraftEditService {
  constructor(
    private readonly txs: QuotationTransactionsService,
    private readonly access: PaymentAccessService,
    private readonly parties: PaymentPartiesService,
    private readonly gst: PaymentGstService,
  ) {}

  create(actor: Actor, input: unknown) {
    const body = object(input, [
      'idempotencyKey', 'clientId', 'kind', 'currency', 'amount', 'effectiveDate',
      'paymentMethodId', 'bankAccountId', 'agreementId', 'advanceRequestId',
      'referenceNumber', 'chequeDate', 'chequeBank', 'payerName', 'notes', 'taxability',
      'placeOfSupply', 'sacCode', 'taxCodeId', 'indeterminable', 'rateIndeterminable', 'natureIndeterminable',
      'reverseCharge', 'description', 'taxEvidence',
    ]);
    const operationKey = operationDigest(body.idempotencyKey);
    const kind = choice(body.kind, paymentKinds, 'payment kind');
    const currency = inr(body.currency ?? 'INR');
    const amount = money(body.amount, 'payment amount');
    const effStr = body.effectiveDate ? istDateStr(String(body.effectiveDate)) : istDateStr();
    const effectiveDate = istDateValue(effStr);
    const clientId = idText(body.clientId);
    const paymentMethodId = idText(body.paymentMethodId);
    const reqHash = digest({
      actor: actor.sub, clientId, kind, currency, amount: fixed(amount), effectiveDate: effStr,
      paymentMethodId, bankAccountId: body.bankAccountId ?? null, agreementId: body.agreementId ?? null,
      advanceRequestId: body.advanceRequestId ?? null, ref: normalizeRef(body.referenceNumber),
      taxability: body.taxability ?? null, placeOfSupply: body.placeOfSupply ?? null,
      sacCode: body.sacCode ?? null, taxCodeId: body.taxCodeId ?? null,
      indeterminable: body.indeterminable ?? null, rateIndeterminable: body.rateIndeterminable ?? null,
      natureIndeterminable: body.natureIndeterminable ?? null, reverseCharge: body.reverseCharge ?? null,
      description: body.description ?? null, taxEvidence: body.taxEvidence ?? null,
    });

    return this.txs.write(async tx => {
      await paymentLock(tx);
      const existing = await tx.paymentRecord.findUnique({ where: { operationKey } });
      if (existing) {
        if (existing.requestHash !== reqHash) {
          throw new ConflictException('This payment idempotency key was already used with different details.');
        }
        return this.access.payment(tx, actor, existing.id, pp.view);
      }

      await assertFinancialPeriodOpen(tx, effectiveDate);
      const resolved = await this.parties.resolveInputs(tx, actor, {
        clientId,
        paymentMethodId,
        bankAccountId: body.bankAccountId,
        agreementId: body.agreementId,
        advanceRequestId: body.advanceRequestId,
        permission: pp.record,
      });

      const refNorm = normalizeRef(body.referenceNumber);
      const uniqueKey = referenceUniqueKey(resolved.methodKind, resolved.bankAccount?.id, refNorm, 'DRAFT');
      if (uniqueKey) {
        const dup = await tx.paymentRecord.findUnique({ where: { referenceUniqueKey: uniqueKey }, select: { id: true } });
        if (dup) throw new ConflictException('Duplicate non-cash reference number already exists on another payment.');
      }

      const chequeDate = body.chequeDate ? istDateStr(String(body.chequeDate)) : null;
      const chequeBank = nullableText(body.chequeBank, 'cheque drawer bank', 120) ?? null;
      const payerName = nullableText(body.payerName, 'payer name', 120) ?? null;
      const notes = nullableText(body.notes, 'payment notes', 1000) ?? null;
      const gstSnap = await this.gst.resolveAdvanceGst(tx, {
        clientId: resolved.client.id,
        kind,
        currency,
        amount,
        effectiveDate,
        agreementId: resolved.agreement?.id,
        advanceRequestId: resolved.advanceRequest?.id,
        taxability: body.taxability,
        placeOfSupply: body.placeOfSupply,
        sacCode: body.sacCode,
        taxCodeId: body.taxCodeId,
        indeterminable: body.indeterminable,
        rateIndeterminable: body.rateIndeterminable,
        natureIndeterminable: body.natureIndeterminable,
        reverseCharge: body.reverseCharge,
        description: body.description,
        taxEvidence: body.taxEvidence,
        notes,
      });

      const payerDetails = json({
        referenceRaw: body.referenceNumber ? String(body.referenceNumber).trim().slice(0, 100) : null,
        chequeDate,
        chequeBank,
        payerName,
      });
      const snapshot = json({
        schemaVersion: 1,
        kind,
        currency,
        amount: fixed(amount),
        effectiveDate: effStr,
        organization: resolved.organization,
        client: { id: resolved.client.id, displayName: resolved.client.displayName, legalName: resolved.client.legalName || resolved.client.individualName || resolved.client.displayName, gstin: resolved.client.gstin },
        address: resolved.client.addresses[0] ?? {},
        method: { id: resolved.method.id, code: resolved.method.code, name: resolved.method.name, kind: resolved.methodKind },
        bankAccount: resolved.bankAccount ? { id: resolved.bankAccount.id, bank: resolved.bankAccount.bank, accountLastFour: resolved.bankAccount.accountLastFour } : null,
        agreementId: resolved.agreement?.id ?? null,
        advanceRequestNumber: resolved.advanceRequest?.number ?? null,
        referenceNormalized: refNorm,
        notes,
      });

      const row = await tx.paymentRecord.create({
        data: {
          operationKey,
          requestHash: reqHash,
          clientId: resolved.client.id,
          creatorId: actor.sub,
          kind,
          currency,
          amount: fixed(amount),
          effectiveDate,
          paymentMethodId: resolved.method.id,
          methodKind: resolved.methodKind,
          bankAccountId: resolved.bankAccount?.id ?? null,
          agreementId: resolved.agreement?.id ?? null,
          advanceRequestId: resolved.advanceRequest?.id ?? null,
          referenceNormalized: refNorm,
          referenceUniqueKey: uniqueKey,
          payerDetails,
          notes,
          gstAdvanceSnapshot: gstSnap ? (json(gstSnap) as Prisma.InputJsonObject) : undefined,
          snapshot,
          snapshotHash: digest(snapshot),
          status: PaymentStatus.DRAFT,
          isSimulated: false,
        },
      });
      await paymentAudit(tx, actor, 'PaymentRecord', row.id, 'CREATE_DRAFT', { kind, amount: fixed(amount) });
      return this.access.payment(tx, actor, row.id, pp.view);
    });
  }

  update(actor: Actor, rawId: string, input: unknown) {
    const id = idText(rawId);
    const body = object(input, [
      'version', 'amount', 'effectiveDate', 'paymentMethodId', 'bankAccountId',
      'referenceNumber', 'chequeDate', 'chequeBank', 'payerName', 'notes',
      'taxability', 'placeOfSupply', 'sacCode', 'taxCodeId', 'indeterminable', 'rateIndeterminable', 'natureIndeterminable', 'reverseCharge', 'description', 'taxEvidence',
    ]);
    return this.txs.write(async tx => {
      await paymentLock(tx);
      const existing = await this.access.payment(tx, actor, id, pp.record);
      if (!['DRAFT', 'REJECTED'].includes(existing.status)) {
        throw new ConflictException('Only Draft or Rejected payments can be edited.');
      }
      checkVersion(body.version, existing.version);

      const amount = body.amount !== undefined ? money(body.amount, 'payment amount') : money(existing.amount);
      const effStr = body.effectiveDate !== undefined ? istDateStr(String(body.effectiveDate)) : istDateStr(existing.effectiveDate);
      const effectiveDate = istDateValue(effStr);
      await assertFinancialPeriodOpen(tx, effectiveDate);

      const methodId = body.paymentMethodId !== undefined ? idText(body.paymentMethodId) : existing.paymentMethodId;
      const bankId = body.bankAccountId !== undefined ? (body.bankAccountId ? idText(body.bankAccountId) : null) : existing.bankAccountId;
      const resolved = await this.parties.resolveInputs(tx, actor, {
        clientId: existing.clientId,
        paymentMethodId: methodId,
        bankAccountId: bankId,
        agreementId: existing.agreementId,
        advanceRequestId: existing.advanceRequestId,
        permission: pp.record,
      });

      const oldPayer = record(existing.payerDetails);
      const rawRef = body.referenceNumber !== undefined ? body.referenceNumber : oldPayer.referenceRaw;
      const refNorm = normalizeRef(rawRef);
      const uniqueKey = referenceUniqueKey(resolved.methodKind, resolved.bankAccount?.id, refNorm, 'DRAFT');
      if (uniqueKey) {
        const dup = await tx.paymentRecord.findFirst({ where: { referenceUniqueKey: uniqueKey, id: { not: id } }, select: { id: true } });
        if (dup) throw new ConflictException('Duplicate non-cash reference already exists on another payment.');
      }

      const chequeDate = body.chequeDate !== undefined ? (body.chequeDate ? istDateStr(String(body.chequeDate)) : null) : (oldPayer.chequeDate ?? null);
      const chequeBank = body.chequeBank !== undefined ? (nullableText(body.chequeBank, 'cheque drawer bank', 120) ?? null) : (oldPayer.chequeBank ?? null);
      const payerName = body.payerName !== undefined ? (nullableText(body.payerName, 'payer name', 120) ?? null) : (oldPayer.payerName ?? null);
      const notes = body.notes !== undefined ? (nullableText(body.notes, 'payment notes', 1000) ?? null) : existing.notes;
      const prevGst = record(existing.gstAdvanceSnapshot);
      const gstSnap = await this.gst.resolveAdvanceGst(tx, {
        clientId: existing.clientId,
        kind: existing.kind,
        amount,
        effectiveDate,
        agreementId: existing.agreementId,
        advanceRequestId: existing.advanceRequestId,
        taxability: body.taxability !== undefined ? body.taxability : prevGst.taxability,
        placeOfSupply: body.placeOfSupply !== undefined ? body.placeOfSupply : prevGst.placeOfSupply,
        sacCode: body.sacCode !== undefined ? body.sacCode : prevGst.sacCode,
        taxCodeId: body.taxCodeId !== undefined ? body.taxCodeId : prevGst.taxCodeId,
        indeterminable: body.indeterminable !== undefined ? body.indeterminable : (body.rateIndeterminable === undefined && body.natureIndeterminable === undefined ? prevGst.indeterminable : undefined),
        rateIndeterminable: body.rateIndeterminable !== undefined ? body.rateIndeterminable : prevGst.rateIndeterminable,
        natureIndeterminable: body.natureIndeterminable !== undefined ? body.natureIndeterminable : prevGst.natureIndeterminable,
        reverseCharge: body.reverseCharge,
        description: body.description !== undefined ? body.description : prevGst.description,
        taxEvidence: body.taxEvidence !== undefined ? body.taxEvidence : prevGst.taxEvidence,
        notes,
      });

      const payerDetails = json({
        referenceRaw: rawRef ? String(rawRef).trim().slice(0, 100) : null,
        chequeDate,
        chequeBank,
        payerName,
      });
      const snapshot = json({
        schemaVersion: 1,
        kind: existing.kind,
        currency: 'INR',
        amount: fixed(amount),
        effectiveDate: effStr,
        organization: resolved.organization,
        client: { id: resolved.client.id, displayName: resolved.client.displayName, legalName: resolved.client.legalName || resolved.client.individualName || resolved.client.displayName, gstin: resolved.client.gstin },
        address: resolved.client.addresses[0] ?? {},
        method: { id: resolved.method.id, code: resolved.method.code, name: resolved.method.name, kind: resolved.methodKind },
        bankAccount: resolved.bankAccount ? { id: resolved.bankAccount.id, bank: resolved.bankAccount.bank, accountLastFour: resolved.bankAccount.accountLastFour } : null,
        agreementId: existing.agreementId,
        advanceRequestNumber: resolved.advanceRequest?.number ?? null,
        referenceNormalized: refNorm,
        notes,
      });

      await tx.paymentRecord.update({
        where: { id },
        data: {
          amount: fixed(amount),
          effectiveDate,
          paymentMethodId: resolved.method.id,
          methodKind: resolved.methodKind,
          bankAccountId: resolved.bankAccount?.id ?? null,
          referenceNormalized: refNorm,
          referenceUniqueKey: uniqueKey,
          payerDetails,
          notes,
          gstAdvanceSnapshot: gstSnap ? (json(gstSnap) as Prisma.InputJsonObject) : undefined,
          snapshot,
          snapshotHash: digest(snapshot),
          approvedHash: null,
          verifiedAt: null,
          verifiedById: null,
          approvedAt: null,
          status: 'DRAFT',
          version: { increment: 1 },
        },
      });
      await paymentAudit(tx, actor, 'PaymentRecord', id, 'UPDATE_DRAFT', { amount: fixed(amount), effectiveDate: effStr });
      return this.access.payment(tx, actor, id, pp.view);
    });
  }
}
